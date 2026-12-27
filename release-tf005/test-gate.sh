#!/usr/bin/env bash
# Exercise the exact production command inside an isolated synthetic filesystem.
# All keys, /etc files and the Git repository live in container tmpfs.
set -euo pipefail
root=$PWD
bundle=${1:?scan directory required}
scratch=$(mktemp -d "$root/_004/gate.XXXXXX")
trap 'rm -rf "$scratch"' EXIT
mkdir -p "$scratch/release-tf004" "$scratch/release-tf005" "$scratch/labs"
cp release-tf004/{commits,binaries.sha256} "$scratch/release-tf004/"
cp release-tf005/attest.py "$scratch/release-tf005/"
cp -R labs/terraform "$scratch/labs/"
cp -R "$bundle"/{standard,tf014} "$scratch/"
chmod 755 "$scratch"
docker run --rm --pull never -i --user 0:0 --read-only --network none --cap-drop ALL \
  --security-opt no-new-privileges --tmpfs /tmp:rw,noexec,nosuid,nodev,size=96m \
  --tmpfs /etc/jumptotech:rw,noexec,nosuid,nodev,mode=755,size=96m \
  -v "$scratch:/input:ro" jtt-tf005-hosttest:local bash -seu <<'INNER'
umask 077
cd /tmp
export HOME=/tmp
cp -R /input/{release-tf004,release-tf005,labs} .
git init -q
git add .
git -c user.name=fixture -c user.email=fixture@invalid commit -qm fixture
rev=$(git rev-parse HEAD)
d=/etc/jumptotech/tf-releases/$rev
mkdir -p "$d"
cp -R /input/{standard,tf014} "$d/"
s=$(cut -d' ' -f1 "$d/standard/image-id.txt")
k=$(cut -d' ' -f1 "$d/tf014/image-id.txt")
key=/etc/jumptotech/terraform-release.pem
gate() { python3 -I release-tf005/attest.py production "$rev" "$s" "$k"; }
refuse() {
  if gate >/dev/null 2>&1; then echo "Accepted $1"; exit 1; fi
  echo "Rejected $1"
}
refuse 'missing trust'
openssl genrsa -out private 3072
openssl rsa -in private -pubout -out "$key"
for purpose in test production; do
  python3 -I release-tf005/attest.py "$purpose-manifest" "$rev" "$s" "$k" "$d" >"$d/manifest.json"
  openssl dgst -sha256 -sign private -out "$d/manifest.sig" "$d/manifest.json"
  if [[ $purpose == test ]]; then refuse 'test purpose even with trusted key'; fi
done
gate
extra=labs/terraform/tf-014-dynamic-blocks/setup/untracked.tf
touch "$extra"
refuse 'untracked setup input'
rm "$extra"
gate
chmod 666 "$key"
refuse 'writable key'
chmod 600 "$key"
echo '#' >>labs/terraform/tf-014-dynamic-blocks/lab.yaml
refuse 'changed checkout'
git restore labs/terraform/tf-014-dynamic-blocks/lab.yaml
gate
echo ' ' >>"$d/tf014/providers.base.cdx.json"
refuse 'changed SBOM'
echo 'PASS: isolated trust policy'
INNER
