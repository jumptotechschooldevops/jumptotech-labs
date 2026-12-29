#!/usr/bin/env python3
"""Create deterministic OpenTofu contexts with only the three verified providers."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
from zipfile import ZIP_STORED, ZipFile, ZipInfo

root, work = map(Path, sys.argv[1:])
os.umask(0o022)
versions = {"local": "2.9.1", "random": "3.9.1", "kubernetes": "3.6.0"}
profiles = {"standard": ("local", "random"), "tf014": ("kubernetes",)}
pins = {
    "local": "f654ff7b3f7be69280ce0edc2a41fdda0922d0d1062a6051a4a286cbabec4919",
    "random": "c424a2b6075d779744d900b56d48a3bce9186a791684b5769b82d149a3de3d2f",
    "kubernetes": "8b4a92ea4fcd12fdd67cbb24c8462f804f7804d4dfc39dd1ae3bd60465f65fcb",
}

for profile, providers in profiles.items():
    ctx = work / profile
    ctx.mkdir()
    for source, name in ((root/"Runtime.Dockerfile", "Dockerfile"), (root/"cli.tofurc", "cli.tofurc"),
                         (work/"bin/tofu", "tofu")):
        shutil.copyfile(source, ctx/name)
    shutil.copytree(root/"apk", ctx/"apk")
    (ctx/"checks").mkdir()
    (ctx/"licenses").mkdir()
    shutil.copyfile(root/"sources/tofu/LICENSE", ctx/"licenses/opentofu.LICENSE")
    providers_lock, hcl = [], {}
    for provider in providers:
        name = f"terraform-provider-{provider}"
        version = versions[provider]
        license_path = root/"sources"/name/"LICENSE"
        shutil.copyfile(license_path, ctx/"licenses"/f"{provider}.LICENSE")
        hcl[provider] = {"source": f"hashicorp/{provider}", "version": version}
        binary = (work/"bin"/name).read_bytes()
        relative = f"registry.opentofu.org/hashicorp/{provider}/{name}_{version}_linux_amd64.zip"
        archive = ctx/"mirror"/relative
        archive.parent.mkdir(parents=True, exist_ok=True)
        with ZipFile(archive, "w") as target:
            for filename, payload, mode in [(f"{name}_v{version}", binary, 0o100755),
                                             ("LICENSE.txt", license_path.read_bytes(), 0o100644)]:
                entry = ZipInfo(filename, (1980, 1, 1, 0, 0, 0))
                entry.external_attr = mode << 16
                entry.create_system = 3
                target.writestr(entry, payload, compress_type=ZIP_STORED)
        actual = hashlib.sha256(archive.read_bytes()).hexdigest()
        if actual != pins[provider]:
            raise ValueError(f"provider differs from accepted TF-064: {provider}")
        providers_lock.append(f"{actual}  {relative}")
        legacy = ctx/"mirror"/relative.replace("registry.opentofu.org", "registry.terraform.io")
        legacy.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(archive, legacy)
    (ctx/"checks/providers.sha256").write_text("\n".join(providers_lock) + "\n")
    (ctx/"checks/check.tf.json").write_text(json.dumps({"terraform": {"required_providers": hcl}}, sort_keys=True))
