"""Offline regressions. Execute only the extracted status functions against mocks."""
import json
from pathlib import Path
import re
import subprocess as sp
import unittest

doc = Path("release-tf005/SSM-RU.md").read_text()
helpers = doc[doc.index("slot_count()"):doc.index("for tool in jq")]


def check(payload, expected="true", rc=0):
    return sp.run(["bash", "-c", """set -euo pipefail
ops() { cat; return "$MOCK_EXIT"; }
""" + helpers + 'MOCK_EXIT=$1; empty_sessions "$2"', "mock", str(rc), expected],
                  input=payload, text=True, capture_output=True).returncode == 0


def status(slots=0, paused=True, db=True):
    return json.dumps(dict(ok=True, data=dict(database=dict(ok=db),
        capacity=dict(occupying=slots), launchesPaused=paused)))


class Release(unittest.TestCase):
    def test_paused(self):
        self.assertTrue(check(status()))

    def test_running(self):
        self.assertTrue(check(status(paused=False), "false"))
        self.assertFalse(check(status(paused=False)))

    def test_occupied(self):
        self.assertFalse(check(status(1)))

    def test_invalid_slots(self):
        for value in [None, -1, "0", False, 0.25]:
            self.assertFalse(check(status(value)))

    def test_unhealthy(self):
        self.assertFalse(check(status(db=False)))

    def test_missing(self):
        for payload in ["", "{}", status(paused=None), status()+status(), "invalid"]:
            self.assertFalse(check(payload))

    def test_operator_failure(self):
        self.assertFalse(check(status(), rc=1))

    def test_order(self):
        for step in ["prod stop api", "sed -i 's/^LAB_LAUNCHES_PAUSED"]:
            self.assertIn("\nempty_sessions true\n"+step, doc)
        self.assertIn("\nempty_sessions false\nLAB_LAUNCHES_PAUSED=true prod", doc)

    def test_drill_id(self):
        for text in [doc, Path("release-tf008/independent.sh").read_text()]:
            name, = re.findall(r'JTT_TEST_RUN_ID="?([^" ]+)"? bash scripts/db-restore-drill.sh', text)
            self.assertRegex(name.replace("$$","123").replace("$GITHUB_RUN_ID","321"), r"^[a-zA-Z0-9]+$")

    def test_inventory(self):
        def catalog(ref):
            rows=sp.check_output(["git","ls-tree","-d",ref+":labs/terraform"],text=True)
            return {row.split()[3]:row.split()[2] for row in rows.splitlines()}
        before, after = catalog("0503267b"), catalog("HEAD")
        self.assertEqual(len(before), 13)
        self.assertEqual(len(after.keys()-before.keys()), 37)
        self.assertTrue(all(before[k] != after[k] for k in before))
        self.assertEqual(sorted(k[:6] for k in after), [f"tf-{i:03}" for i in range(1,51)])
        for k in after:
            lab=Path("labs/terraform")/k
            self.assertEqual((lab/"setup").is_dir(), k[:6] not in {"tf-027","tf-031"})
            self.assertIn("id: "+k[:6].upper(), (lab/"lab.yaml").read_text().splitlines())


if __name__ == "__main__":
    unittest.main()
