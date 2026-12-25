#!/usr/bin/env bash
# Run from _004. Read the image filesystem by immutable ID, never execute it.
set -euo pipefail
work=$(mktemp -d)
cid=
cleanup() {
  if [[ -n $cid ]]; then docker rm "$cid" >/dev/null; fi
  rm -rf "$work"
}
trap cleanup EXIT
for profile in standard tf014 archive; do
  read -r id platform < "evidence/$profile/image-id.txt"
  [[ $platform = linux/amd64 && $id =~ ^sha256:[0-9a-f]{64}$ ]]
  cid=$(docker create --platform linux/amd64 --network none --cap-drop ALL --security-opt no-new-privileges --pull never "$id")
  docker cp "$cid:/usr/local/bin/terraform" "$work/terraform"
  cmp bin/terraform "$work/terraform"
  docker cp "$cid:/opt/terraform/mirror" "$work/$profile"
  diff -r "contexts/$profile/mirror" "$work/$profile"
  for zip in "$work/$profile"/registry.terraform.io/hashicorp/*/*.zip; do
    name=$(basename "$zip")
    name=${name%%_*}
    unzip -p "$zip" "${name}_v*" | cmp - "bin/$name"
    echo "MATCH $profile $name"
  done
  docker rm "$cid" >/dev/null
  cid=
done
