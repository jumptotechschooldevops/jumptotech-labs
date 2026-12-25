#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
OLD=0503267b0ea615e8ed63e2fa90dcb85280a2206f
phase=${1:?preflight|backup|switch|accept|rollback}
[[ ${APPROVE:-} == "$phase:${NEW:?}" && $PWD == /srv/jumptotech-labs ]] || exit 64
[[ ${EXTERNAL_FREEZE:-} == "$NEW" && -z ${DOCKER_HOST:-}${DOCKER_CONTEXT:-} ]] || exit 64
export DOCKER_HOST=unix:///var/run/docker.sock
[[ $(uname -sm) == 'Linux x86_64' && $(docker version --format '{{.Server.Arch}}') == amd64 ]] || exit 64
[[ -f .env && ! -L .env && -O .env && $(stat -c %a .env) == 600 ]] || exit 64
[[ $NEW =~ ^[0-9a-f]{40}$ && $TREE =~ ^[0-9a-f]{40}$ ]] || exit 64
exec 9>/srv/jumptotech/evidence/tf022.lock
flock -n 9
export BACKUP_DIR=/srv/jumptotech/backups/postgres BACKUP_STATUS_DIR=/srv/jumptotech/backups/status
unset TERRAFORM_SANDBOX_IMAGE TERRAFORM_TF014_SANDBOX_IMAGE LAB_LAUNCHES_PAUSED JTT_COMMIT TERRAFORM_SANDBOX_IMAGE_ID TERRAFORM_TF014_SANDBOX_IMAGE_ID
prod() { docker compose -f docker-compose.yml -f docker-compose.runtime.yml -f docker-compose.observability.yml -f docker-compose.production.yml -f docker-compose.production-observability.yml --profile observability "$@"; }
ops() { prod exec -T api node /app/node_modules/.bin/tsx apps/api/src/operator-cli.ts "$@"; }
slot_count() {
  ops status --json | jq -ser 'select(length==1) | .[0] | select(.ok==true and .data.database.ok==true) | .data.capacity.occupying | select(type=="number" and .>=0 and floor==.)'
}
empty_sessions() {
  ops status --json | jq -se --argjson paused "${1:-null}" 'length==1 and (.[0] |
    .ok==true and .data.database.ok==true and .data.capacity.occupying==0 and
    (.data.launchesPaused|type=="boolean") and ($paused==null or .data.launchesPaused==$paused))' >/dev/null
}
for tool in jq trivy unzip sha256sum python3; do command -v "$tool"; done
kube_guard() {
  local rev=$1 found
  found=$(git ls-tree "$rev" -- .kube) || return 1
  [[ -z "$found" && -d .kube && ! -L .kube ]] || return 1
  [[ $(stat -c '%d:%i:%u:%g:%a' .kube) == "$(cat "$E/kube.identity")" ]] || exit 64
}
student_snapshot() {
  docker exec -i -u postgres -e PGOPTIONS='-c default_transaction_read_only=on' "$PG" sh -ec 'psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$E/src/scripts/db-restore-drill/fingerprint.sql" |
    grep -E '^table (students|users|user_roles|access_entitlements|lab_progress|lab_attempts) '
}

if [[ $phase == preflight ]]; then
test "$(git rev-parse HEAD)" = "$OLD"
test "$(git rev-parse origin/main)" = "$NEW"
test "$(git rev-parse "$NEW^{tree}")" = "$TREE"
git merge-base --is-ancestor "$OLD" "$NEW"
git diff --quiet HEAD --
git diff --exit-code "$OLD" "$NEW" -- services/progress/migrations
git diff --stat "$OLD" "$NEW"
test -d .kube && test ! -L .kube || exit 1
git show "$NEW:.dockerignore" | grep -Fx '**/.kube' >/dev/null
E=$(mktemp -d "/srv/jumptotech/evidence/tf005-$NEW.XXXXXX")
printf 'Evidence directory %s\n' "$E"
printf '%s\n' "$OLD" > "$E/previous-commit"
stat -c '%d:%i:%u:%g:%a' .kube >"$E/kube.identity"
kube_guard "$OLD"
kube_guard "$NEW"
cp -p .env "$E/env.previous"
test "$(stat -c %a .env)" = 600
make production-config-check
make production-preflight ARGS="--backup-dir $BACKUP_DIR --report $E/before.txt"
make private-beta-smoke ARGS="--report-dir $E/before"
mkdir "$E/src"
git archive "$NEW" | tar -x -C "$E/src"

empty_sessions false
sha256sum "$E/env.previous" >"$E/env.sha256"
echo preflight >"$E/state"
exit 0
fi
[[ $E =~ ^/srv/jumptotech/evidence/tf005-$NEW\.[a-zA-Z0-9]{6}$ && ! -L $E && -O $E && $(stat -c %a "$E") == 700 ]] || exit 64
sha256sum -c "$E/env.sha256"
kube_guard HEAD
git diff --quiet HEAD --
[[ $(git rev-parse "$NEW^{tree}") == "$TREE" ]] || exit 64
git diff --exit-code "$OLD" "$NEW" -- services/progress/migrations
state=$(cat "$E/state")
if [[ $phase == rollback ]]; then
 [[ $state =~ ^(draining|stopped|backup|switching|switched|accepted)$ ]] || exit 64
 [[ $(git rev-parse HEAD) == "$NEW" || $(git rev-parse HEAD) == "$OLD" ]] || exit 64
set -euo pipefail
OLD=$(cat "$E/previous-commit")
test "$OLD" = 0503267b0ea615e8ed63e2fa90dcb85280a2206f
git diff --quiet HEAD --
git diff --exit-code "$OLD" HEAD -- services/progress/migrations
PG=$(cat "$E/previous-pg")
test "$(docker inspect -f '{{.Id}}' "$(prod ps -q postgres)")" = "$PG"
test "$(awk '$1=="jumptotech/lab-terraform:latest" {print $2}' "$E/images")" = sha256:911e119634319827fe3a0d83deb4ac7c720bf4076f3789f8489347cd97a21a2e
test "$(wc -l < "$E/images")" -eq 5
while read -r ref id keep; do
  test "$(docker image inspect -f '{{.Id}}' "$keep")" = "$id"
done <"$E/images"
running=$(prod ps --status running -q api)
if [[ -n $running ]]; then
  empty_sessions
  prod stop api
else
  [[ ${INDEPENDENT_ZERO_SESSIONS:-} == "$NEW" && -z $(prod ps --status running -q api) ]] || exit 1
fi
student_snapshot >"$E/at-rollback"
umask 022
kube_guard "$OLD"
git checkout --no-overwrite-ignore --detach "$OLD"
kube_guard HEAD
npm ci
umask 077
cp -p "$E/env.previous" .env
while read -r ref id keep; do
  test "$(docker image inspect -f '{{.Id}}' "$keep")" = "$id"
  if [[ $(docker image inspect -f '{{.Id}}' "$ref" 2>/dev/null || true) != "$id" ]]; then
    [[ $ref != *@* ]] || exit 64
    docker image tag "$keep" "$ref"
  fi
done <"$E/images"
make production-config-check
make production-preflight ARGS="--backup-dir $BACKUP_DIR --report $E/rollback.txt"
prod up -d --no-deps --no-build --pull never --wait --wait-timeout 900 sandboxd api terminal web
kube_guard HEAD
test "$(git rev-parse HEAD)" = "$OLD"
test "$(docker inspect -f '{{.Id}}' "$(prod ps -q postgres)")" = "$PG"
test "$(find labs/terraform -mindepth 2 -maxdepth 2 -name lab.yaml | wc -l)" -eq 13
test "$(prod exec -T api printenv TERRAFORM_SANDBOX_IMAGE)" = jumptotech/lab-terraform:latest
while read -r ref id keep; do
  test "$(docker image inspect -f '{{.Id}}' "$ref")" = "$id"
done <"$E/images"
for svc in sandboxd api terminal web; do
  cid=$(prod ps -q "$svc")
  ref=$(docker inspect -f '{{.Config.Image}}' "$cid")
  test "$(docker inspect -f '{{.Image}}' "$cid")" = "$(awk -v r="$ref" '$1==r {print $2}' "$E/images")"
done
empty_sessions false
make private-beta-smoke ARGS="--report-dir $E/rollback"
ops status
prod exec -T api sh -ec 'test "$(find /app/labs/terraform -name lab.yaml | wc -l)" -eq 13'
student_snapshot >"$E/restored"
cmp "$E/at-rollback" "$E/restored"
echo rolled-back >"$E/state"
exit 0
fi
B=/etc/jumptotech/tf-releases/$NEW
PUB=/etc/jumptotech/terraform-release.pem
openssl pkey -pubin -in "$PUB" -outform DER | sha256sum
test "$(openssl pkey -pubin -in "$PUB" -outform DER | sha256sum | cut -d' ' -f1)" = "$FP"
T=jumptotech/lab-terraform:tf005-$NEW
F=$T-tf014
verify_bundle() {
  python3 -I "$E/src/release-tf005/attest.py" production-manifest "$NEW" "$S" "$K" "$B" >"$E/expected.json" &&
  cmp "$E/expected.json" "$B/manifest.json" &&
  openssl dgst -sha256 -verify "$PUB" -signature "$B/manifest.sig" "$E/expected.json"
}
gate() {
  verify_bundle &&
  test "$(docker image inspect -f '{{.Id}}' "$T")" = "$S" &&
  test "$(docker image inspect -f '{{.Id}}' "$F")" = "$K" &&
  jq -se 'length == 4 and all(.[]; (.Results | length) > 0) and all(.[] | .Results[]; (.Vulnerabilities // [] | length)==0)' "$E"/{standard,tf014}/{image,providers}.json
}

case "$phase" in
backup)
 [[ $state == preflight && $(git rev-parse HEAD) == "$OLD" ]] || exit 64
 cmp .env "$E/env.previous"
[[ $NEW =~ ^[a-f0-9]{40}$ && $TREE =~ ^[a-f0-9]{40}$ ]] || exit 64
[[ $BACKUP_COPY_HOOK == /* && -x $BACKUP_COPY_HOOK ]] || exit 64
export BACKUP_COPY_HOOK BACKUP_RETENTION_DAYS=0
verify_bundle
openssl dgst -sha256 -verify "$PUB" -signature "$B/images.tar.sig" "$B/images.tar"
python3 -I "$E/src/release-tf005/archive.py" "$B/images.tar" "$S" "$K"
for tag in "$T" "$F"; do
  if docker image inspect "$tag" >/dev/null 2>&1; then echo "Tag exists"; exit 1; fi
done
docker image load -i "$B/images.tar"
docker image tag "$S" "$T"
docker image tag "$K" "$F"
bash "$E/src/scripts/scan-terraform-sandbox.sh" "$S" "$E/standard" standard
bash "$E/src/scripts/scan-terraform-sandbox.sh" "$K" "$E/tf014" tf014
gate
ops status
while :; do n=$(slot_count); [[ $n == 0 ]] && break; echo "Занято $n"; sleep 30; done
PG=$(docker inspect -f '{{.Id}}' "$(prod ps -q postgres)")
test -n "$PG"
printf '%s\n' "$PG" >"$E/previous-pg"
export JTT_DB_CONTAINER=$PG
oldtf=$(prod exec -T api printenv TERRAFORM_SANDBOX_IMAGE)
test -n "$oldtf"
test "$oldtf" = jumptotech/lab-terraform:latest
OLD_IMG=sha256:911e119634319827fe3a0d83deb4ac7c720bf4076f3789f8489347cd97a21a2e
test "$(docker image inspect -f '{{.Os}}/{{.Architecture}}' "$oldtf")" = linux/amd64
docker image inspect -f '{{json .RepoDigests}}' "$oldtf" |
  jq -e --arg h "$OLD_IMG" 'any(.[]; split("@")[-1] == $h)' >/dev/null
[[ $OLD_IMG =~ ^sha256:[0-9a-f]{64}$ ]] || exit 64
test "$(docker image inspect -f '{{.Id}}' "$oldtf")" = "$OLD_IMG"
save_image() {
  local ref=$1 id=$2 key=$3 keep
  keep=jumptotech/tf005-rollback:$key-$(basename "$E")
  docker image tag "$id" "$keep"
  printf '%s %s %s\n' "$ref" "$id" "$keep" >>"$E/images"
}
save_image "$oldtf" "$OLD_IMG" terraform
for svc in api terminal sandboxd web; do
  cid=$(prod ps -q "$svc")
  save_image "$(docker inspect -f '{{.Config.Image}}' "$cid")" "$(docker inspect -f '{{.Image}}' "$cid")" "$svc"
done
test "$(wc -l < "$E/images")" -eq 5
empty_sessions false
echo draining >"$E/state"
LAB_LAUNCHES_PAUSED=true prod up -d --no-deps --no-build --pull never --wait api
ops status
empty_sessions true
prod stop api
echo stopped >"$E/state"
student_snapshot > "$E/students-before"
test "$(wc -l < "$E/students-before")" -eq 6
ARCHIVE=$(scripts/db-backup.sh --label pre-migration)
test -f "$ARCHIVE.sha256"
printf '%s\n' "$ARCHIVE" >"$E/archive"
scripts/db-restore.sh --verify-only "$ARCHIVE"
bash "$E/src/scripts/terraform-restore-check.sh" "$PG" "$ARCHIVE" | tee "$E/restore.txt"
grep -q '^PASS:' "$E/restore.txt"
sha256sum "$ARCHIVE" "$ARCHIVE.sha256" >"$E/backup.sha256"
echo backup >"$E/state"
;;
switch)
 [[ $state == backup && $(git rev-parse HEAD) == "$OLD" ]] || exit 64
 [[ -z $(prod ps --status running -q api) ]] || exit 64
 sha256sum -c "$E/backup.sha256"
 [[ ${REMOTE_COPY_SHA256:?} == "$(head -1 "$E/backup.sha256"|cut -d' ' -f1)" ]] || exit 64
 PG=$(cat "$E/previous-pg")
 student_snapshot | cmp "$E/students-before" -
 echo switching >"$E/state"
gate
umask 022
kube_guard "$NEW"
git checkout --no-overwrite-ignore --detach "$NEW"
kube_guard HEAD
npm ci
npm run validate:labs -- --strict
test "$(find labs/terraform -mindepth 2 -maxdepth 2 -name lab.yaml | wc -l)" -eq 50
umask 077
python3 - "$NEW" "$T" "$F" "$S" "$K" <<'PY'
import os, pathlib, sys, tempfile
keys = "JTT_COMMIT TERRAFORM_SANDBOX_IMAGE TERRAFORM_TF014_SANDBOX_IMAGE TERRAFORM_SANDBOX_IMAGE_ID TERRAFORM_TF014_SANDBOX_IMAGE_ID LAB_LAUNCHES_PAUSED".split()
values = dict(zip(keys, sys.argv[1:] + ["true"]))
p = pathlib.Path(".env")
if not p.is_file() or p.is_symlink() or p.stat().st_uid != os.geteuid(): raise ValueError("unsafe env")
lines = [s for s in p.read_text().splitlines() if s.partition("=")[0].strip() not in values]
with tempfile.NamedTemporaryFile(mode="w", dir=".", delete=False) as f:
    f.write("\n".join(lines + [k+"="+v for k,v in values.items()])+"\n")
os.replace(f.name, p)
PY
make production-config-check
make production-preflight ARGS="--backup-dir $BACKUP_DIR --report $E/candidate.txt"
prod config --format json | jq -e --arg t "$T" --arg f "$F" '.services.api.environment | .TERRAFORM_SANDBOX_IMAGE==$t and .TERRAFORM_TF014_SANDBOX_IMAGE==$f and .LAB_LAUNCHES_PAUSED=="true"' >/dev/null
gate
umask 022
prod build sandboxd api terminal web
prod up -d --no-deps --no-build --pull never --wait --wait-timeout 900 sandboxd api terminal web
umask 077
test "$(docker inspect -f '{{.Id}}' "$(prod ps -q postgres)")" = "$PG"
student_snapshot > "$E/students-after"
diff -u "$E/students-before" "$E/students-after"
ops status
empty_sessions true
prod exec -T api sh -ec 'test "$(find /app/labs/terraform -name lab.yaml | wc -l)" -eq 50'
kube_guard HEAD
echo switched >"$E/state"
;;
accept)
 [[ $state == switched && $(git rev-parse HEAD) == "$NEW" ]] || exit 64
 PG=$(cat "$E/previous-pg")
 [[ $(docker inspect -f '{{.Id}}' "$(prod ps -q postgres)") == "$PG" ]] || exit 64
 for svc in api web sandboxd terminal postgres; do
 docker inspect "$(prod ps -q "$svc")" | jq -e '.[0].State | .Running and ((.Health.Status // "healthy")=="healthy")' >/dev/null
 done
 test "$(prod exec -T api printenv TERRAFORM_SANDBOX_IMAGE_ID)" = "$S"
 test "$(prod exec -T api printenv TERRAFORM_TF014_SANDBOX_IMAGE_ID)" = "$K"
 (cd labs/terraform && sha256sum ./*/lab.yaml | sort) >"$E/catalog"
 prod exec -T api sh -ec 'cd /app/labs/terraform && sha256sum ./*/lab.yaml' | sort | cmp "$E/catalog" -
gate
empty_sessions true
sed -i 's/^LAB_LAUNCHES_PAUSED=true$/LAB_LAUNCHES_PAUSED=false/' .env
chmod 600 .env
prod up -d --no-deps --no-build --pull never --wait api
make private-beta-smoke ARGS="--report-dir $E/after"
empty_sessions false
echo accepted >"$E/state"
;;
*) exit 2;;
esac
