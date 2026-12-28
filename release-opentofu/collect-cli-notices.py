#!/usr/bin/env python3
"""Collect version-bound license and notice files from the verified Go module cache."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

NOTICES = re.compile(r"^(?:licen[sc]es?|copying|copyright|notice|unlicense|third[-_]party[-_]notices)(?:[.-].+)?$", re.I)


def escaped(value):
    return re.sub("[A-Z]", lambda match: "!" + match[0].lower(), value)


def modules(go, binary):
    details = subprocess.check_output([go, "version", "-m", binary], text=True)
    selected = []
    for line in details.splitlines():
        fields = line.strip().split()
        if fields and fields[0] in ("mod", "dep"):
            selected.append(fields[1:])
        elif fields and fields[0] == "=>":
            selected[-1] = fields[1:]
    return selected, details.splitlines()[0].split()[-1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("go", "binary", "source", "cache", "output"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    modules_found, go_version = modules(str(args.go), str(args.binary))
    args.output.mkdir(parents=True, exist_ok=False)
    inventory = []
    for spec in modules_found + [["stdlib", go_version]]:
        name = spec[0]
        version = spec[1] if len(spec) > 1 else "vendored"
        summed = False
        if name == "github.com/opentofu/opentofu":
            root = args.source
        elif name == "stdlib":
            root = args.go.resolve().parent.parent
        elif name.startswith("./"):
            root = args.source / name
            if not root.resolve().is_relative_to(args.source.resolve()):
                raise ValueError("vendored source escaped checkout")
        else:
            cache_name = escaped(name)
            cache_version = escaped(version)
            root = args.cache / f"{cache_name}@{cache_version}"
            archived_sum = args.cache / "cache/download" / cache_name / "@v" / f"{cache_version}.ziphash"
            summed = len(spec) == 3 and archived_sum.is_file() and archived_sum.read_text().strip() == spec[2]
            if not summed:
                inventory.append({"module": name, "version": version, "status": "missing verified module cache"})
                continue
        records = {}
        if root.is_dir():
            # Prefer top-level notices. If none exist, check the next two levels
            # for repositories that keep notices in a dedicated directory.
            matches = [p for p in root.iterdir() if p.is_file() and NOTICES.fullmatch(p.name)]
            if not matches:
                matches = [p for pat in ("*/*", "*/*/*") for p in root.glob(pat)
                           if p.is_file() and NOTICES.fullmatch(p.name)]
            for path in sorted(matches):
                if path.is_symlink() or path.stat().st_size > 2_000_000:
                    continue
                dest = args.output / f"{name.removeprefix('./')}@{version}" / path.relative_to(root)
                dest.parent.mkdir(parents=True, exist_ok=True)
                payload = path.read_bytes()
                dest.write_bytes(payload)
                records[str(dest.relative_to(args.output))] = hashlib.sha256(payload).hexdigest()
        inventory.append({"module": name, "version": version,
                          "go_checksum_verified": summed, "notices_sha256": records,
                          "status": "collected" if records else "manual notice review required"})
    (args.output / "inventory.json").write_text(json.dumps(inventory, indent=2) + "\n")
    unresolved = [row for row in inventory if row["status"] != "collected"]
    print(json.dumps({"modules": len(inventory), "collected": len(inventory) - len(unresolved),
                      "unresolved": unresolved}, indent=2))
    if unresolved:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
