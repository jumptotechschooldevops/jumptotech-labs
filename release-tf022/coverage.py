"""Generate the test matrix, or check redacted evidence from a trusted UI runner."""

import json, re, sys, subprocess
from pathlib import Path


def plan():
    result = {}
    for i, d in enumerate(sorted(Path("labs/terraform").glob("*/lab.yaml")), 1):
        code = f"TF-{i:03}"
        text = d.read_text()
        checks = re.findall(
            r"^  - type: (\S+)",
            text.split("\nrequirements:\n")[1].split("\nhints:")[0],
            re.M,
        )
        if not checks or re.findall(r"^id: (.+)$", text, re.M) != [code]:
            raise ValueError(d)
        steps = "oidc access launch isolation initial_reject incorrect_reject solved progress reset reset_reject cleanup".split()
        if i == 14:
            steps += ["plan_only"]
        if i == 48:
            steps += ["decisions_visible", "missing_decisions_reject"]
        tree = subprocess.check_output(
            ["git", "rev-parse", "HEAD:" + str(d.parent)], text=True
        ).strip()
        result[code] = dict(
            tree=tree,
            profile="tf014" if i == 14 else "standard",
            checks=checks,
            setup=re.findall(r"^    - type: (\S+)", text, re.M),
            steps=steps,
        )
    if len(result) != 50:
        raise ValueError("catalog")
    return result


def accept(matrix, report, rev, ids):
    if set(matrix) != set(report):
        raise ValueError("incomplete")
    for lab, spec in matrix.items():
        expected = dict(
            revision=rev,
            tree=spec["tree"],
            image=ids[spec["profile"]],
            requirements=[True] * len(spec["checks"]),
            setup=[True] * len(spec["setup"]),
            steps=dict.fromkeys(spec["steps"], True),
        )
        if json.dumps(expected, sort_keys=True) != json.dumps(
            report[lab], sort_keys=True
        ):
            raise ValueError(lab)


if __name__ == "__main__":
    subprocess.run(
        ["git", "diff", "--exit-code", "HEAD", "--", "labs/terraform"], check=True
    )
    matrix = plan()
    if len(sys.argv) == 1:
        print(json.dumps(matrix, indent=2))
    else:
        f, s, k = sys.argv[1:]
        if s == k or not all(re.fullmatch("sha256:[0-9a-f]{64}", x) for x in [s, k]):
            raise ValueError("ID")
        accept(
            matrix,
            json.loads(Path(f).read_bytes()),
            subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
            dict(standard=s, tf014=k),
        )
        print("PASS evidence coverage 50")
