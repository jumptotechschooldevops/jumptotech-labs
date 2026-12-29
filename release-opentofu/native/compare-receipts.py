#!/usr/bin/env python3
"""Compare exact public GitHub job receipts; does not approve an artifact."""
import json
import re
import sys


def require(value, message):
    if not value:
        raise SystemExit(f"NO-GO: {message}")


left, right = (json.loads(open(name, encoding="utf-8").read()) for name in sys.argv[1:3])
expected_run, expected_head = sys.argv[3:]
for expected_slot, row in ((1, left), (2, right)):
    require(row["slot"] == expected_slot and row["run"] == expected_run and row["candidate"] == expected_head,
            "wrong run, slot or Git head")
    require(row["schema"] == 2 and row["platform"] == "linux/amd64" and row["vulnerabilities"] == 0,
            "wrong receipt schema, platform or nonzero vulnerability findings")
    require(re.fullmatch(r"[a-f0-9]{64}", row.get("boot_sha256", "")), "invalid boot receipt")
    for key in ("public_input_sha256", "cli_sha256", "trivy_db_sha256"):
        require(re.fullmatch(r"[a-f0-9]{64}", row[key]), f"invalid {key}")
    require(set(row["images"]) == {"standard", "tf014"}, "wrong OCI profiles")
    for image in row["images"].values():
        require(re.fullmatch(r"[a-f0-9]{64}", image["archive_sha256"]), "invalid OCI archive hash")
        for key in ("manifest", "config"):
            require(re.fullmatch(r"sha256:[a-f0-9]{64}", image[key]), f"invalid OCI {key}")
        require(image["layers"] and all(re.fullmatch(r"sha256:[a-f0-9]{64}", item) for item in image["layers"]),
                "invalid OCI layers")


def comparable(row):
    shared = {k: v for k, v in row.items() if k not in {"boot_sha256", "slot", "images"}}
    shared["images"] = {name: {k: v for k, v in image.items() if k != "archive_sha256"}
                        for name, image in row["images"].items()}
    return shared


require(left["boot_sha256"] != right["boot_sha256"], "both jobs report the same VM boot")
require(comparable(left) == comparable(right), "native results differ")
print(json.dumps({"result": "matching-native-amd64-receipts", "candidate": expected_head, "run": expected_run,
                  "images": comparable(left)["images"],
                  "archive_sha256": {"A": {k: v["archive_sha256"] for k, v in left["images"].items()},
                                     "B": {k: v["archive_sha256"] for k, v in right["images"].items()}},
                  "owner_acceptance": "pending-independent-verification"}, indent=2))
