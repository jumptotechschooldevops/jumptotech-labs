#!/usr/bin/env python3
"""Compare exact public GitHub job receipts; does not approve an artifact."""
import json
from pathlib import Path
import re
import sys


def require(value, message):
    if not value:
        raise SystemExit(f"NO-GO: {message}")


left, right = (json.loads(Path(name).read_bytes()) for name in sys.argv[1:3])
expected_run, expected_head, jobs_file = sys.argv[3:]
jobs = json.loads(Path(jobs_file).read_bytes())["jobs"]
workers = []
for expected_slot, name, row in ((1, "Native AMD64 A", left), (2, "Native AMD64 B", right)):
    require(row["slot"] == expected_slot and row["run"] == expected_run and row["candidate"] == expected_head,
            "wrong run, slot or Git head")
    require(row["schema"] == 2 and row["platform"] == "linux/amd64" and row["vulnerabilities"] == 0,
            "wrong receipt schema, platform or nonzero vulnerability findings")
    require(re.fullmatch(r"[a-f0-9]{64}", row.get("boot_sha256", "")), "invalid boot receipt")
    for key in ("public_input_sha256", "cli_sha256", "trivy_db_sha256",
                "transport_sha256", "transport_certificate_sha256"):
        require(re.fullmatch(r"[a-f0-9]{64}", row[key]), f"invalid {key}")
    matches = [job for job in jobs if job["name"] == name]
    require(len(matches) == 1, f"missing or ambiguous GitHub job for slot {expected_slot}")
    job = matches[0]
    require(str(job["run_id"]) == expected_run and job["run_attempt"] == 1 and job["head_sha"] == expected_head and
            job["status"] == "completed" and job["conclusion"] == "success" and
            job["labels"] == ["ubuntu-24.04"] and job["runner_group_name"] == "GitHub Actions" and
            type(job["runner_id"]) is int and job["runner_id"] > 0 and
            job["runner_name"] == row["runner_name"] and re.fullmatch(r"GitHub Actions [0-9]+", job["runner_name"]),
            f"unverified GitHub runner for slot {expected_slot}")
    workers.append({"job_id": job["id"], "runner_id": job["runner_id"], "runner_name": job["runner_name"],
                    "boot_sha256": row["boot_sha256"], "transport_sha256": row["transport_sha256"]})
    require(set(row["images"]) == {"standard", "tf014"}, "wrong OCI profiles")
    for image in row["images"].values():
        require(re.fullmatch(r"[a-f0-9]{64}", image["archive_sha256"]), "invalid OCI archive hash")
        for key in ("manifest", "config"):
            require(re.fullmatch(r"sha256:[a-f0-9]{64}", image[key]), f"invalid OCI {key}")
        require(image["layers"] and all(re.fullmatch(r"sha256:[a-f0-9]{64}", item) for item in image["layers"]),
                "invalid OCI layers")


def comparable(row):
    shared = {k: v for k, v in row.items()
              if k not in {"boot_sha256", "runner_name", "transport_sha256", "slot", "images"}}
    shared["images"] = {name: {k: v for k, v in image.items() if k != "archive_sha256"}
                        for name, image in row["images"].items()}
    return shared


require(left["boot_sha256"] != right["boot_sha256"], "both jobs report the same VM boot")
for field in ("job_id", "runner_id", "runner_name"):
    require(workers[0][field] != workers[1][field], f"GitHub jobs share {field}")
require(comparable(left) == comparable(right), "native results differ")
print(json.dumps({"result": "matching-native-amd64-receipts", "candidate": expected_head, "run": expected_run,
                  "workers": {"A": workers[0], "B": workers[1]},
                  "images": comparable(left)["images"],
                  "archive_sha256": {"A": {k: v["archive_sha256"] for k, v in left["images"].items()},
                                     "B": {k: v["archive_sha256"] for k, v in right["images"].items()}},
                  "owner_acceptance": "pending-independent-verification"}, indent=2))
