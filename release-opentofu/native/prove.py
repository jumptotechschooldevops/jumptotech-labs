#!/usr/bin/env python3
"""Emit public, non-secret build receipts. Independent validation is separate."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys
import tarfile


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_bytes())


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode()


def boot_receipt(run, boot_id):
    require(re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", boot_id),
            "missing or invalid Linux boot ID")
    return hashlib.sha256(f"jtt-native-boot-v2\n{run}\n{boot_id}".encode()).hexdigest()


def oci(archive, profile, *, layout=None):
    with tarfile.open(archive, "r:") as tar:
        names = [entry.name for entry in tar]
        require(len(names) == len(set(names)), "duplicate OCI path")
        index_member = tar.getmember("index.json")
        require(index_member.isfile(), "OCI index must be a regular file")
        (descriptor,) = json.load(tar.extractfile(index_member))["manifests"]
        verified = {}

        def payload(info):
            digest = info["digest"]
            require(re.fullmatch(r"sha256:[a-f0-9]{64}", digest), "OCI descriptor")
            name = "blobs/sha256/" + digest[7:]
            member = tar.getmember(name)
            require(member.isfile() and member.size == info["size"], "OCI blob metadata")
            with tar.extractfile(member) as stream:
                require(hashlib.file_digest(stream, "sha256").hexdigest() == digest[7:], "OCI blob checksum")
            verified[name] = member
            return member

        manifest = json.load(tar.extractfile(payload(descriptor)))
        config = json.load(tar.extractfile(payload(manifest["config"])))
        require((config["architecture"], config["os"]) == ("amd64", "linux"), "OCI platform")
        labels = config["config"]["Labels"]
        require(labels["io.jtt.iac.profile"] == profile and labels["io.jtt.iac.cli-build"] == "jtt-security-2",
                "OCI runtime profile")
        for layer in manifest["layers"]:
            payload(layer)
        if layout is not None:
            marker = tar.getmember("oci-layout")
            require(marker.isfile() and json.load(tar.extractfile(marker))["imageLayoutVersion"] == "1.0.0",
                    "OCI layout marker")
            layout.mkdir(mode=0o700)
            (layout / "blobs" / "sha256").mkdir(parents=True)
            for name, member in {"index.json": index_member, "oci-layout": marker, **verified}.items():
                with tar.extractfile(member) as source, (layout / name).open("xb") as dest:
                    shutil.copyfileobj(source, dest)
        return {"manifest": descriptor["digest"], "config": manifest["config"]["digest"],
                "layers": [item["digest"] for item in manifest["layers"]], "archive_sha256": sha(archive)}


def results(path, kind, providers):
    rows = read(path)["Results"]
    require(rows and not any(row.get("Vulnerabilities") for row in rows), f"empty or nonzero scan: {path.name}")
    go = [row for row in rows if row.get("Type") == "gobinary"]
    if kind == "image":
        require(len(go) == 1 and go[0]["Target"] == "usr/local/bin/tofu"
                and any(row.get("Class") == "os-pkgs" for row in rows), "wrong runtime scan targets")
    else:
        require({row["Target"] for row in go} == {f"terraform-provider-{p}" for p in providers},
                "wrong provider scan targets")


def sbom_digest(path):
    value = read(path)
    require(value["bomFormat"] == "CycloneDX" and value["components"], "missing SBOM")
    # Random scanner BOM references and timestamps are not package identities.
    # Compare the component inventory, including hashes, PURLs and licenses.
    components = [{k: row.get(k) for k in ("type", "group", "name", "version", "purl", "hashes", "licenses")}
                  for row in value["components"]]
    return hashlib.sha256(canonical(sorted(components, key=canonical))).hexdigest()


def main():
    root, work = map(Path, sys.argv[1:3])
    index, run = sys.argv[3:]
    require(index in ("1", "2") and re.fullmatch(r"[0-9]+", run), "invalid worker coordinates")
    commit, tree = (root/"revision").read_text().splitlines()
    require(all(re.fullmatch(r"[0-9a-f]{40}", field) for field in (commit, tree)), "invalid revision")
    # A cloned runner image can carry the same /etc/machine-id into separate VMs.
    boot_hash = boot_receipt(run, Path("/proc/sys/kernel/random/boot_id").read_text().rstrip("\n"))
    profiles = {}
    for profile, providers in {"standard": ("local", "random"), "tf014": ("kubernetes",)}.items():
        evidence = work/"proof"/profile
        document = oci(work/f"{profile}.tar", profile)
        for kind in ("image", "providers"):
            results(evidence/f"{kind}.json", kind, providers)
            rescan = read(evidence/f"{kind}.rescan.json").get("Results", [])
            require(rescan and not any(row.get("Vulnerabilities") for row in rescan), "failed SBOM rescan")
            document[f"{kind}_sbom_sha256"] = sbom_digest(evidence/f"{kind}.cdx.json")
        profiles[profile] = document
    print(json.dumps({"schema": 2, "run": run, "slot": int(index), "boot_sha256": boot_hash,
                      "candidate": commit, "tree": tree, "platform": "linux/amd64",
                      "public_input_sha256": sha(root/"inputs.sha256"), "cli_sha256": sha(work/"bin/tofu"),
                      "trivy_db_sha256": sha(root/"db/db/trivy.db"), "vulnerabilities": 0, "images": profiles},
                     sort_keys=True, separators=(",", ":")))


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "unpack-oci":
        oci(Path(sys.argv[2]), sys.argv[3], layout=Path(sys.argv[4]))
    else:
        main()
