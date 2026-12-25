"""Bind saved OCI layers, mirrored ZIPs, binary locks and scan evidence."""

import hashlib, io, json, re, subprocess, sys, tarfile, zipfile
from pathlib import Path

here = Path(__file__).resolve().parent


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def lock(path):
    return {n: h for h, n in map(str.split, path.read_text().splitlines())}


def components(f):
    rows = json.loads(f.read_bytes())["components"]
    return sorted(
        (x["name"], x.get("version", ""), x.get("purl", ""))
        for x in rows
        if x["type"] == "library"
    )


def verify(p, images, rev):
    ids = [
        (p / n / "image-id.txt").read_text().split()[0] for n in ("standard", "tf014")
    ]
    expected = subprocess.check_output(
        [
            sys.executable,
            "-I",
            here.parent / "release-tf005/attest.py",
            "test-manifest",
            rev,
            *ids,
            p,
        ]
    )
    check(expected == (p / "test-manifest.json").read_bytes(), "manifest")
    bins = lock(here.parent / "release-tf004/binaries.sha256")
    apk = {l.split()[2] for l in (here / "apk.lock").read_text().splitlines()}
    result = {}
    for n, image in zip(("standard", "tf014"), ids):
        with tarfile.open(images / (n + ".tar")) as t:
            (top,) = json.load(t.extractfile("index.json"))["manifests"]

            def read(ref):
                d = ref["digest"]
                check(re.fullmatch("sha256:[0-9a-f]{64}", d), d)
                raw = t.extractfile("blobs/" + d.replace(":", "/")).read()
                check(len(raw) == ref["size"] and "sha256:" + digest(raw) == d, d)
                return raw

            m = json.loads(read(top))
            ref = top
            if "manifests" in m:
                (ref,) = [
                    x
                    for x in m["manifests"]
                    if x.get("platform", {}).get("architecture") == "amd64"
                ]
                m = json.loads(read(ref))
            c = json.loads(read(m["config"]))
            check(
                image in (top["digest"], ref["digest"], m["config"]["digest"])
                and (c["os"], c["architecture"]) == ("linux", "amd64"),
                n,
            )
            seen = set()
            for layer in m["layers"]:
                with tarfile.open(
                    fileobj=io.BytesIO(read(layer)), mode="r|*"
                ) as archive:
                    for entry in archive:
                        path = entry.name.removeprefix("./")
                        if path == "usr/local/bin/terraform":
                            check(
                                digest(archive.extractfile(entry).read())
                                == bins["bin/terraform"],
                                path,
                            )
                            seen.add(path)
                        if path.startswith("opt/terraform/mirror/") and entry.isfile():
                            raw = archive.extractfile(entry).read()
                            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                                (name,) = [
                                    x
                                    for x in z.namelist()
                                    if x.startswith("terraform-provider-")
                                ]
                                check(
                                    digest(z.read(name))
                                    == bins["bin/" + name.split("_")[0]],
                                    name,
                                )
                            seen.add(
                                digest(raw)
                                + "  "
                                + path[len("opt/terraform/mirror/") :]
                            )
            seen.remove("usr/local/bin/terraform")
            check(
                digest(
                    (
                        "\n".join(sorted(seen, key=lambda x: x.split()[1])) + "\n"
                    ).encode()
                )
                == lock(here / "inputs.lock")["contexts/" + n + "/SHA256SUMS"],
                n + " mirror",
            )
            result[n] = [
                image,
                ref["digest"],
                m["config"]["digest"],
                [l["digest"] for l in m["layers"]],
            ]
        for k in ("image", "providers"):
            rows = components(p / n / (k + ".base.cdx.json"))
            if k == "image":
                check(
                    {
                        a + "-" + b + ".apk"
                        for a, b, u in rows
                        if u.startswith("pkg:apk/")
                    }
                    == apk,
                    "apk",
                )
            if n == "tf014" and k == "providers":
                check(
                    any(
                        a == "github.com/getkin/kin-openapi" and b == "v0.149.0"
                        for a, b, u in rows
                    ),
                    "kin",
                )
            result[n + k] = digest(json.dumps(rows).encode())
    return result


if __name__ == "__main__":
    print(
        json.dumps(
            verify(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]), sort_keys=True
        )
    )
