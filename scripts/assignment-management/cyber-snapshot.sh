#!/bin/bash
# Build an isolated catalog and service tree from immutable Git objects.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
rev=fb44870a218f9d09b30d67624773ee87e52ac796
git cat-file -e "$rev^{commit}"
umask 077
dest=$(mktemp -d /private/tmp/jtt-cyb006.XXXXXXXX)
echo "$dest"
git archive HEAD labs services/{verifier,lab-orchestrator,progress,observability} test-support package.json tsconfig.base.json | tar -xf - -C "$dest"
git archive "$rev" labs/cybersecurity services/verifier/test/cybersecurity.test.ts | tar -xf - -C "$dest"
cp services/progress/migrations/{013_assignment_evidence,014_assignment_exams}.sql "$dest/services/progress/migrations/"
mkdir -p "$dest/apps/api"  "$dest/node_modules/@jumptotech"
cp -R apps/api/{src,package.json,tsconfig.json} "$dest/apps/api/"
git diff 69bf1f95^ "$rev" -- services/lab-orchestrator/src services/verifier/src | (cd "$dest" && patch -s -F0 -p1)
for entry in "$root"/node_modules/*; do
 [[ $(basename "$entry") == @jumptotech ]] || ln -s "$entry" "$dest/node_modules/"
done
for pkg in lab-orchestrator verifier progress observability; do
 ln -s "$dest/services/$pkg" "$dest/node_modules/@jumptotech/$pkg"
done
ln -s "$dest/test-support" "$dest/node_modules/@jumptotech/test-support"
for pkg in lab-orchestrator verifier progress observability; do
 for dep in "$root/services/$pkg/node_modules/"*; do
  if [[ -d "$dep" ]]; then
   mkdir -p "$dest/services/$pkg/node_modules"
   ln -s "$dep" "$dest/services/$pkg/node_modules/"
  fi
 done
done
