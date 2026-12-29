#!/usr/bin/env python3
"""Select one candidate-bound receipt from a systemd journal or GitHub job log."""
import json
import re
import sys


def unique_members(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON member")
        result[key] = value
    return result


def object_from(text):
    value = json.loads(text, object_pairs_hook=unique_members)
    if not isinstance(value, dict):
        raise ValueError("expected JSON object")
    return value


def receipt_from(line, source):
    if source == "journal":
        message = object_from(line).get("MESSAGE")
        if not isinstance(message, str):
            raise ValueError("expected text journal message")
    else:
        message = re.sub(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\s+", "", line, count=1)
    return object_from(message)


def main():
    source, candidate, tree, run, slot = sys.argv[1:]
    if source not in {"journal", "github"} or slot not in {"1", "2"} or not re.fullmatch(r"[0-9]+", run) or any(
        not re.fullmatch(r"[a-f0-9]{40}", value) for value in (candidate, tree)
    ):
        raise SystemExit("NO-GO: invalid receipt coordinates")
    expected = {"schema": 2, "candidate": candidate, "tree": tree, "run": run, "slot": int(slot),
                "platform": "linux/amd64", "vulnerabilities": 0}
    digests = ("boot_sha256", "public_input_sha256", "cli_sha256", "trivy_db_sha256")
    if source == "github":
        digests += ("transport_sha256", "transport_certificate_sha256")
    matches = set()
    for line in sys.stdin:
        try:
            value = receipt_from(line, source)
        except ValueError:
            continue
        if any(type(value.get(key)) is not type(wanted) or value[key] != wanted for key, wanted in expected.items()):
            continue
        if any(not isinstance(value.get(key), str) or not re.fullmatch(r"[a-f0-9]{64}", value[key]) for key in digests):
            continue
        if not isinstance(value.get("images"), dict) or set(value["images"]) != {"standard", "tf014"}:
            continue
        if source == "github" and (
            not isinstance(value.get("runner_name"), str) or not re.fullmatch(r"GitHub Actions [0-9]+", value["runner_name"])
        ):
            continue
        matches.add(json.dumps(value, sort_keys=True, separators=(",", ":")))
        if len(matches) > 1:
            raise SystemExit("NO-GO: ambiguous native receipt")
    if not matches:
        raise SystemExit("NO-GO: native receipt missing for expected candidate, tree, run and slot")
    print(matches.pop())


if __name__ == "__main__":
    main()
