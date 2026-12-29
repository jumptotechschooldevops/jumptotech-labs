"""Only local fixtures. Never invoke the production path."""

import unittest, subprocess, os
from coverage import accept, plan
from pair import compare


class Guards(unittest.TestCase):
    def test_pair(self):
        compare(("a", 1), ("b", 1))
        for b in [("a", 1), ("b", 2)]:
            with self.assertRaises(ValueError):
                compare(("a", 1), b)

    def test_coverage(self):
        m = plan()
        self.assertEqual(
            sum(len(x["checks"]) + len(x["setup"]) for x in m.values()), 641
        )
        images = {"tf014": "k", "standard": "s"}
        report = {
            n: dict(
                tree=x["tree"],
                revision="r",
                image=images[x["profile"]],
                steps=dict.fromkeys(x["steps"], True),
                requirements=[True] * len(x["checks"]),
                setup=[True] * len(x["setup"]),
            )
            for n, x in m.items()
        }
        accept(m, report, "r", images)
        for n in m:
            report[n]["steps"]["cleanup"] = False
            with self.assertRaises(ValueError):
                accept(m, report, "r", images)
            report[n]["steps"]["cleanup"] = True
        del report["TF-048"]
        with self.assertRaises(ValueError):
            accept(m, report, "r", images)

    def test_refusal(self):
        for phase in ["preflight", "backup", "switch", "accept", "rollback"]:
            self.assertEqual(
                subprocess.run(
                    ["bash", "release-tf022/production.sh", phase],
                    env={"NEW": "a" * 40, "PATH": os.environ["PATH"]},
                ).returncode,
                64,
            )


if __name__ == "__main__":
    unittest.main()
