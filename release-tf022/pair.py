"""Offline review. Public keys and approved commit supplied independently."""

from verify import check, verify, digest, here, lock
import json, subprocess as sp, sys, re
from pathlib import Path


def cmd(*args):
    return sp.check_output(args).strip()


def npm(p):
    (r,) = json.loads((p / "npm.json").read_bytes())["Results"]
    check(r["Type"] == "npm" and not r.get("Vulnerabilities"), "npm scan")
    pkgs = {(x["Name"], x["Version"]) for x in r["Packages"]}
    cdx = {
        ((x.get("group", "") + "/" + x["name"]).strip("/"), x["version"])
        for x in json.loads((p / "npm.cdx.json").read_bytes())["components"]
        if x["type"] == "library"
    }
    deps = json.loads((here.parent / "package-lock.json").read_bytes())["packages"]
    for name, d in deps.items():
        if d.get("resolved") and not d.get("link"):
            check(
                d.get("integrity", "").startswith("sha512-")
                and (d.get("name", name.split("node_modules/")[-1]), d["version"])
                in pkgs,
                name,
            )
    check(pkgs == cdx and pkgs, "npm SBOM")
    return sorted(pkgs)


def proof(r, key, index, rev, tree):
    p = r / "proof"
    cmd(
        "openssl",
        "dgst",
        "-sha256",
        "-verify",
        key,
        "-signature",
        r / "proof.sig",
        p / "SHA256SUMS",
    )
    files = {
        "./" + f.relative_to(p).as_posix(): digest(f.read_bytes())
        for f in p.rglob("*")
        if f.is_file() and f != p / "SHA256SUMS"
    }
    check(files == lock(p / "SHA256SUMS"), "proof hashes")
    check(
        lock(p / "exports.sha256")
        == {n: digest((r / n).read_bytes()) for n in ("standard.tar", "tf014.tar")},
        "changed export",
    )
    run = (p / "run.txt").read_text().splitlines()
    check(
        re.fullmatch("[0-9]{8,14}", run[0])
        and run[1:]
        == [
            digest((here / "build.sh").read_bytes()),
            rev,
            tree,
            "X64",
            "Linux x86_64",
            "amd64",
        ],
        "platform/revision",
    )
    check((p / "build-index").read_text().strip() == str(index), "index")
    host = (p / "host").read_text().strip()
    check(re.fullmatch("[a-f0-9]{64}", host), "machine")
    for f in ["commits", "binaries.sha256"]:
        check(
            (p / f).read_bytes() == (here.parent / "release-tf004" / f).read_bytes(), f
        )
    check("PASS role drift detected" in (p / "database.log").read_text(), "database")
    identity = verify(p, r, rev)
    check(identity == json.loads((p / "identity.json").read_bytes()), "identity")
    return host, (run, identity, npm(p))


def compare(a, b):
    check(a[0] != b[0], "same machine")
    check(a[1] == b[1], "build mismatch")


if __name__ == "__main__":
    rev, a, b, k1, k2 = sys.argv[1:]
    check(cmd("git", "rev-parse", "HEAD").decode() == rev, "checkout")
    cmd("git", "diff", "--exit-code", "HEAD", "--")
    tree = cmd("git", "rev-parse", "HEAD^{tree}").decode()
    check(
        len(
            {
                cmd("openssl", "pkey", "-pubin", "-in", k, "-outform", "DER")
                for k in (k1, k2)
            }
        )
        == 2,
        "same signer",
    )
    compare(proof(Path(a), k1, 1, rev, tree), proof(Path(b), k2, 2, rev, tree))
    print("PASS signed pair", rev, tree)
