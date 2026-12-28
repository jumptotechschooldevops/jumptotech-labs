#!/usr/bin/env python3
"""Compare offline provider ZIPs and validate the final OCI filesystem layers."""
import argparse
import hashlib
import json
import re
import tarfile
from pathlib import PurePosixPath

CLI = "usr/local/bin/tofu"
OLD_CLI = "usr/local/bin/terraform"
MIRROR = "opt/terraform/mirror/"
HOSTS = ("registry.terraform.io", "registry.opentofu.org")
EXPECTED_PROVIDERS = {
    "standard": {"local": "2.9.1", "random": "3.9.1"},
    "tf014": {"kubernetes": "3.6.0"},
}


def digest(stream):
    with stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def archive_manifests(outer):
    try:
        manifest = outer.extractfile("manifest.json")
    except KeyError:
        def blob(info):
            algorithm, identifier = info["digest"].split(":")
            require(algorithm == "sha256" and re.fullmatch("[0-9a-f]{64}", identifier), "invalid OCI blob path")
            entry = outer.getmember(f"blobs/sha256/{identifier}")
            require(entry.isfile() and entry.size == info["size"]
                    and digest(outer.extractfile(entry)) == identifier, "invalid OCI blob integrity")
            return entry.name

        index = json.load(outer.extractfile("index.json"))
        for descriptor in index["manifests"]:
            image = json.load(outer.extractfile(blob(descriptor)))
            yield {"Config": blob(image["config"]), "Layers": [blob(layer) for layer in image["layers"]]}
    else:
        yield from json.load(manifest)


def read_images(archive, forbid_digest=None):
    with tarfile.open(archive) as outer:
        for image in archive_manifests(outer):
            with outer.extractfile(image["Config"]) as config_file:
                config_bytes = config_file.read()
                config = json.loads(config_bytes)
            require(config.get("os") == "linux" and config.get("architecture") == "amd64",
                    "unexpected runtime platform")
            paths, links, metadata = {}, {}, set()
            for layer_name in image["Layers"]:
                with tarfile.open(fileobj=outer.extractfile(layer_name), mode="r|*") as layer:
                    for entry in layer:
                        name = str(PurePosixPath(entry.name))
                        metadata.add(name)
                        if entry.issym() or entry.islnk():
                            links[name] = entry.linkname
                            continue
                        if not entry.isfile():
                            continue
                        is_archive = name.startswith(MIRROR) and name.endswith(".zip")
                        if name in {CLI, OLD_CLI} or is_archive or (forbid_digest is not None and entry.size > 20_000_000):
                            sha = digest(layer.extractfile(entry))
                            require(sha != forbid_digest, "Terraform binary present in final OCI layer")
                            paths[name] = sha
            yield config, "sha256:" + hashlib.sha256(config_bytes).hexdigest(), paths, links, metadata


def providers(paths, links, profile, final):
    result = {}
    pat = re.compile(r"registry\.(terraform\.io|opentofu\.org)/hashicorp/(\w+)/terraform-provider-\2_([0-9.]+)_linux_amd64\.zip")
    for name in sorted(paths.keys() | links.keys()):
        if not name.startswith(MIRROR) or not name.endswith(".zip"):
            continue
        match = pat.fullmatch(name.removeprefix(MIRROR))
        require(match is not None, f"unexpected mirror artifact {name}")
        ecosystem, provider, version = match.groups()
        require(EXPECTED_PROVIDERS[profile].get(provider) == version, f"wrong provider profile {name}")
        if name not in paths:
            target = str(PurePosixPath(links[name]))
            require(target in paths, f"unresolved provider hardlink {name}")
        else:
            target = name
        result[(ecosystem, provider)] = paths[target]
    require(len(result) == len(EXPECTED_PROVIDERS[profile]) * (2 if final else 1), "incomplete mirror")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--accepted", required=True)
    parser.add_argument("--profile", required=True, choices=EXPECTED_PROVIDERS)
    parser.add_argument("--archive", required=True)
    parser.add_argument("--tofu", required=True)
    args = parser.parse_args()
    accepted_images = list(read_images(args.accepted))
    # The two accepted images contain the same Terraform CLI. Discriminate using
    # the exact provider set so a standard profile cannot supply the TF-014 proof.
    def is_profile(paths, links):
        try:
            providers(paths, links, args.profile, False)
            return OLD_CLI in paths
        except ValueError:
            return False
    old, = [row for row in accepted_images if is_profile(row[2], row[3])]
    (config, image_id, paths, links, all_paths), = read_images(args.archive, forbid_digest=old[2][OLD_CLI])
    require(paths.get(CLI) == digest(open(args.tofu, "rb")), "wrong OpenTofu binary in image")
    require(OLD_CLI not in paths and links.get(OLD_CLI) == "tofu", "the compatibility executable must be a symlink")
    require("usr/share/licenses/jtt-experimental/terraform.LICENSE" not in all_paths, "stale Terraform CLI notice in image")
    require("usr/share/licenses/jtt-experimental/opentofu.LICENSE" in all_paths, "missing OpenTofu LICENSE")
    require(config["config"]["User"] == "1001:1001", "unexpected runtime user")
    labels = config["config"]["Labels"]
    require(labels.get("io.jtt.iac.runtime") == "opentofu-1.13.14"
            and labels.get("io.jtt.iac.profile") == args.profile, "unexpected runtime or profile label")
    former = providers(old[2], old[3], args.profile, False)
    current = providers(paths, links, args.profile, True)
    for provider in EXPECTED_PROVIDERS[args.profile]:
        require(former["terraform.io", provider] == current["terraform.io", provider] ==
                current["opentofu.org", provider], f"provider bytes differ: {provider}")
    print(json.dumps({"status": "PASS", "profile": args.profile, "config_id": image_id,
                      "tofu_sha256": paths[CLI],
                      "verified_provider_zip_sha256": {p: current["opentofu.org", p] for p in EXPECTED_PROVIDERS[args.profile]},
                      "terraform_binary_in_final_layers": False}, indent=2))


if __name__ == "__main__":
    main()
