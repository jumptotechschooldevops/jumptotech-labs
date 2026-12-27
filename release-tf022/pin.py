from pathlib import Path
import hashlib, shutil, sys

root = Path(__file__).resolve().parent
ctx, apk = map(Path, sys.argv[1:])
locked = {}
for row in (root / "apk.lock").read_text().splitlines():
    digest, repo, name = row.split()
    locked[name] = digest
if len(locked) != 39 or set(locked) != {x.name for x in apk.iterdir()}:
    raise ValueError("unexpected package set")
for name, h in locked.items():
    if hashlib.sha256((apk / name).read_bytes()).hexdigest() != h:
        raise ValueError(name)
for p in ("standard", "tf014"):
    d = ctx / p
    f = d / "Dockerfile"
    s = f.read_text()
    start = s.index("RUN set -eux;")
    end = s.index("    addgroup", start)
    if s[start:end].count("apk ") != 2:
        raise ValueError("runtime changed")
    shutil.copytree(apk, d / "apk")
    f.write_text(
        s[:start]
        + "RUN --mount=type=bind,source=apk,target=/apks set -eux; apk verify /apks/*.apk; apk --no-network --no-cache add /apks/*.apk; "
        + s[end:]
    )
