# TF-PRODUCTION-RELEASE-008 • инструкция для будущего одобренного выпуска

**Статус NO-GO до явного допуска владельца. Команды для production не выполнялись.** Не запускать документ целиком. Использовать блоки последовательно в Bash, с остановкой на любой ошибке. Внеплановые миграции, неизвестный предыдущий образ, неготовое восстановление или отсутствие внешнего ограничения входа запрещают переключение. Не изменять .kube и другие проекты.

## Подготовка на доверенной сборочной машине

После ревью, отдельного разрешения на merge и фиксации полного SHA основного дерева получить чистую копию одобренной версии. Использовать инструкции release-tf004/README.md по подготовке macOS arm64. На доверенном чистом сборщике выполнить следующие команды только после проверки содержимого патчей. Для уже собранной пары ID повторить проверку файлов и сканирование, не перезаписывать старые теги. Выполнить контрольную сборку на отдельной доверенной машине с Linux amd64 и сверить бинарники перед подписанием. На Linux требуются клоны исходников, проверенный кэш модулей и Docker, как описано в release-tf005/linux-repeat.sh. Запуск команды в Docker Desktop на M-серии остаётся эмуляцией.

~~~bash
set -euo pipefail
umask 022
NEW=$(git rev-parse HEAD)
git diff --quiet HEAD --
git rev-parse 'HEAD^{tree}'
bash release-tf004/build.sh
(cd _004 && bash ../release-tf004/repeat.sh && bash ../release-tf004/images.sh)
bash release-tf005/linux-repeat.sh
(
  cd _004
  export PATH="$PWD/tools/go/bin:$PATH" GOPATH="$PWD/gopath" GOCACHE="$PWD/cache"
  export GOTOOLCHAIN=local GOENV=off GOWORK=off CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 GOPROXY=https://proxy.golang.org GOSUMDB=sum.golang.org
  mkdir tf005-openapi
  cp -R src/terraform-provider-kubernetes/. tf005-openapi/
  cp ../release-tf005/openapi_test.go tf005-openapi/manifest/openapi/tf005_test.go
  cd tf005-openapi
  go test -mod=readonly -count=1 ./manifest/openapi
)
~~~

Проверить независимое совпадение с release-tf004/binaries.sha256 для CLI, Local, Random и Kubernetes. Archive в поставку не включён. Перед подписанием проверить размер, лицензионный комплект и отсутствие ключей, ответов и других лишних файлов в образах. Закрепить новые ID в карточке выпуска. Для тестов использовать закрытые сценарии из доверенного хранилища с доступом только проверяющего. Сначала выполнить полный цикл, затем браузерные тесты с уникальным проектом на свободных портах, затем снять тестовый стенд. Не переиспользовать чужой проект Docker. При сбое снять только созданный для этого теста стенд.

~~~bash
npm ci
npm run typecheck
npm run validate:labs -- --strict
bash scripts/test-production-host-scripts.sh
node_modules/.bin/vitest run --root services/verifier test/terraform-incorrect test/terraform-tf014
python3 release-tf004/lifecycle.py
export E2E_PROJECT=jtt-tf005 E2E_TF005=1 E2E_LINUX_SANDBOX_IMAGE=jumptotech/lab-linux:tf005
npx playwright install chromium --only-shell
bash e2e/stack.sh run terraform-release terraform-capacity --trace off
JTT_TEST_RUN_ID=tf008$$ bash scripts/db-restore-drill.sh
read -rp 'Clean 0503267b checkout with npm ci: ' BASE
bash release-tf005/rollback.sh "$BASE"
~~~

Собрать комплект заново без исключений Trivy. Использовать только свежую БД. Ключ RSA утверждает владелец. Закрытый ключ доступен только на доверенной машине подписания. При отдельной машине подписания перенести проверенные материалы с контрольными суммами. Вводится путь к защищённому ключу, не его содержимое. Не использовать тестовый ключ.

~~~bash
export PATH="$PWD/_004/tools:$PATH" TRIVY_CACHE_DIR="$PWD/_004/trivy-cache"
umask 077
B="$PWD/_004/release-$NEW"
mkdir "$B"
S=$(cut -d' ' -f1 _004/evidence/standard/image-id.txt)
K=$(cut -d' ' -f1 _004/evidence/tf014/image-id.txt)
(cd _004 && bash ../release-tf004/verify-images.sh)
trivy image --download-db-only
for p in standard tf014; do
  id=$S
  if [[ $p == tf014 ]]; then id=$K; fi
  bash scripts/scan-terraform-sandbox.sh "$id" "$B/$p" "$p"
  for f in image providers; do
    trivy convert -f cyclonedx -o "$B/$p/$f.cdx.json" "$B/$p/$f.json"
    trivy sbom --scanners vuln -f json -o "$B/$p/$f.rescan.json" "$B/$p/$f.cdx.json"
  done
done
bash release-tf005/rescan.sh "$B"
python3 -I release-tf005/attest.py production-manifest "$NEW" "$S" "$K" "$B" >"$B/manifest.json"
docker image save -o "$B/images.tar" "$S" "$K"
python3 -I release-tf005/archive.py "$B/images.tar" "$S" "$K"
read -rp 'Approved private key file on signing machine: ' KEY
openssl pkey -in "$KEY" -pubout -out "$B/public.pem"
for f in manifest.json images.tar; do
  sig=$f.sig
  if [[ $f == manifest.json ]]; then sig=manifest.sig; fi
  openssl dgst -sha256 -sign "$KEY" -out "$B/$sig" "$B/$f"
  openssl dgst -sha256 -verify "$B/public.pem" -signature "$B/$sig" "$B/$f"
done
openssl pkey -pubin -in "$B/public.pem" -outform DER | sha256sum
unset KEY
~~~

Передать B штатным утверждённым способом. Не доверять ключу из того же комплекта без независимой проверки. До переключения сверить локальную политику обслуживания и текущий runbook, подтвердить доступ к старым образам и успешный внешний backup. Если платформа не позволяет закрыть общий вход при сохранении тестового доступа, остановиться.

## Инструкция владельцу для существующей SSM-сессии

Команды ниже подготовлены, в production не исполнялись. Основа — docs/runbooks/private-beta-deployment.md §§6–7 и private-beta-operations.md §3. Выполнять по блокам в Bash из корня существующего production checkout под штатной операторской учётной записью. Не копировать весь документ в терминал. При любой ошибке остановиться. Дождаться исправлений, отдельного review, разрешений на merge и deployment. Выполнять после утверждения основного коммита и подготовки подписанного комплекта. Не подставлять b6e9f83 или текущий локальный SHA как разрешённый выпуск.

### 1. Одобренное дерево и предварительные проверки

NEW и TREE получить из согласованной карточки выпуска вне сервера. Не вычислять одобрение из текущего main. BACKUP_COPY_HOOK — существующий утверждённый исполняемый файл копирования в S3 с уже настроенным окружением. Не вводить ключи или пароли. При несовпадении baseline, изменениях миграций или других несогласованных изменениях остановиться.

~~~bash
set -euo pipefail
set +x
umask 077
OLD=0503267b0ea615e8ed63e2fa90dcb85280a2206f
read -rp 'Approved main SHA: ' NEW
read -rp 'Approved tree SHA: ' TREE
read -rp 'Existing absolute backup copy hook path: ' BACKUP_COPY_HOOK
[[ $NEW =~ ^[a-f0-9]{40}$ && $TREE =~ ^[a-f0-9]{40}$ ]]
[[ $BACKUP_COPY_HOOK == /* && -x $BACKUP_COPY_HOOK ]]
export BACKUP_COPY_HOOK BACKUP_RETENTION_DAYS=0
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
git fetch origin main
[[ $NEW =~ ^[0-9a-f]{40}$ && $TREE =~ ^[0-9a-f]{40}$ ]]
test "$(git rev-parse HEAD)" = "$OLD"
test "$(git rev-parse FETCH_HEAD)" = "$NEW"
test "$(git rev-parse "$NEW^{tree}")" = "$TREE"
git merge-base --is-ancestor "$OLD" "$NEW"
git diff --quiet HEAD --
git diff --exit-code "$OLD" "$NEW" -- services/progress/migrations
git diff --stat "$OLD" "$NEW"
E=$(mktemp -d "/srv/jumptotech/evidence/tf005-$NEW.XXXXXX")
printf 'Evidence directory %s\n' "$E"
printf '%s\n' "$OLD" > "$E/previous-commit"
cp -p .env "$E/env.previous"
test "$(stat -c %a .env)" = 600
make production-config-check
make production-preflight ARGS="--backup-dir $BACKUP_DIR --report $E/before.txt"
make private-beta-smoke ARGS="--report-dir $E/before"
~~~

### 2. Перенос одобренных образов

Требуется Docker с поддержкой OCI index и сохранением ID при импорте. При изменении ID или типа хранилища остановиться до окна обслуживания. Не заменять ID вручную. Оператор заранее размещает проверенный открытый ключ в /etc/jumptotech/terraform-release.pem и подписанный каталог B в /etc/jumptotech/tf-releases/NEW, где NEW означает полный SHA. Только владелец root может менять ключ, каталог и их родительские пути. Приватный ключ остаётся у ответственного за выпуск вне сервера. Не копировать тестовый ключ. Проверить отпечаток ключа по независимому каналу. До загрузки сверить подпись архива. На этом шаге нужны одобренные S и K из карточки релиза, включая префикс sha256.

~~~bash
mkdir "$E/src"
git archive "$NEW" | tar -x -C "$E/src"
B=/etc/jumptotech/tf-releases/$NEW
PUB=/etc/jumptotech/terraform-release.pem
openssl pkey -pubin -in "$PUB" -outform DER | sha256sum
read -rp 'Approved public key SHA256: ' FP
test "$(openssl pkey -pubin -in "$PUB" -outform DER | sha256sum | cut -d' ' -f1)" = "$FP"
read -rp 'Approved standard image ID: ' S
read -rp 'Approved TF-014 image ID: ' K
T=jumptotech/lab-terraform:tf005-$NEW
F=$T-tf014
verify_bundle() {
  python3 -I "$E/src/release-tf005/attest.py" production-manifest "$NEW" "$S" "$K" "$B" >"$E/expected.json" &&
  cmp "$E/expected.json" "$B/manifest.json" &&
  openssl dgst -sha256 -verify "$PUB" -signature "$B/manifest.sig" "$E/expected.json"
}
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
gate() {
  verify_bundle &&
  test "$(docker image inspect -f '{{.Id}}' "$T")" = "$S" &&
  test "$(docker image inspect -f '{{.Id}}' "$F")" = "$K" &&
  jq -se 'length == 4 and all(.[]; (.Results | length) > 0) and all(.[] | .Results[]; (.Vulnerabilities // [] | length)==0)' "$E"/{standard,tf014}/{image,providers}.json
}
gate
~~~

### 3. Окно обслуживания и защита сессий

Только после успешного gate и отдельного допуска точных образов. Закрыть общий вход штатным механизмом оператора, сохранив доступ тестовой записи. Если нельзя обеспечить это окно, остановиться. Не перезапускать API для паузы до естественного завершения всех активных сессий. Не применять ops end. Сохранить теги сервисов и старый Terraform. В случае разрыва SSM сохранить путь E для возврата.

~~~bash
gate
ops status
while :; do n=$(slot_count); [[ $n == 0 ]] && break; echo "Занято $n"; sleep 30; done
PG=$(docker inspect -f '{{.Id}}' "$(prod ps -q postgres)")
export JTT_DB_CONTAINER=$PG
oldtf=$(prod exec -T api printenv TERRAFORM_SANDBOX_IMAGE)
test -n "$oldtf"
read -rp 'Approved previous Terraform image ID: ' OLD_IMG
[[ $OLD_IMG =~ ^sha256:[0-9a-f]{64}$ ]]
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
LAB_LAUNCHES_PAUSED=true prod up -d --no-deps --no-build --wait api
ops status
empty_sessions true
~~~

Убедиться в состоянии launches paused YES, отсутствии активных сессий и запрете новых запусков. Внешнее ограничение входа должно сохраняться независимо от рестартов. Перед переключением остановить API, чтобы изменение ./labs не стало видно старому приложению.

### 4. Свежий backup и изолированное восстановление

~~~bash
empty_sessions true
prod stop api
student_snapshot() {
  docker exec -i -u postgres -e PGOPTIONS='-c default_transaction_read_only=on' "$PG" sh -ec 'psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$E/src/scripts/db-restore-drill/fingerprint.sql" |
    grep -E '^table (users|user_roles|access_entitlements|lab_progress|lab_attempts) '
}
student_snapshot > "$E/students-before"
test "$(wc -l < "$E/students-before")" -eq 5
ARCHIVE=$(scripts/db-backup.sh --label pre-migration)
test -f "$ARCHIVE.sha256"
printf '%s\n' "$ARCHIVE" >"$E/archive"
scripts/db-restore.sh --verify-only "$ARCHIVE"
bash "$E/src/scripts/terraform-restore-check.sh" "$PG" "$ARCHIVE" | tee "$E/restore.txt"
grep -q '^PASS:' "$E/restore.txt"
~~~

Подтвердить успешную внешнюю копию именно нового архива и его sidecar по журналу утверждённого hook. При несовпадении отпечатков не продолжать. Проверить, что источник не менялся. Не восстанавливать поверх рабочей базы.

### 5. Переключение и проверка перед открытием

Сохранить исходную конфигурацию для отката. Команда ниже изменяет только шесть параметров .env. Ограничение общего входа сохраняется. Не использовать git clean, reset, docker compose down -v, prune или автоматическое обновление всех sandbox-тегов.

~~~bash
gate
umask 022
git checkout --detach "$NEW"
npm ci
npm run validate:labs -- --strict
test "$(find labs/terraform -mindepth 2 -maxdepth 2 -name lab.yaml | wc -l)" -eq 50
umask 077
python3 - "$NEW" "$T" "$F" "$S" "$K" <<'PY'
import os, pathlib, sys, tempfile
keys = "JTT_COMMIT TERRAFORM_SANDBOX_IMAGE TERRAFORM_TF014_SANDBOX_IMAGE TERRAFORM_SANDBOX_IMAGE_ID TERRAFORM_TF014_SANDBOX_IMAGE_ID LAB_LAUNCHES_PAUSED".split()
values = dict(zip(keys, sys.argv[1:] + ["true"]))
p = pathlib.Path(".env")
assert p.is_file() and not p.is_symlink() and p.stat().st_uid == os.geteuid()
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
~~~

Проверить доступ, роли и прежние результаты по контрольным записям. Убедиться, что API на паузе и общее окно по-прежнему закрыто. Затем разрешить запуск для проверки под тестовой записью, пока остальные пользователи не допущены.

~~~bash
gate
empty_sessions true
sed -i 's/^LAB_LAUNCHES_PAUSED=true$/LAB_LAUNCHES_PAUSED=false/' .env
chmod 600 .env
prod up -d --no-deps --no-build --wait api
make private-beta-smoke ARGS="--report-dir $E/after"
empty_sessions false
~~~

В браузере пройти штатный вход тестовым студентом. Проверить 50 уникальных ID и доступность TF-001, 007, 014, 024, 035, 045 и 050. Для каждой открыть терминал, выполнить terraform version, проверить исходное состояние и решение, завершить сессию. Для TF-014 использовать предусмотренный заданием plan без apply. Во время открытой сессии сверить ID образа и ограничения контейнера.

~~~bash
docker ps --filter "ancestor=$T" --filter "ancestor=$F" --format '{{.ID}} {{.Image}}'
read -rp 'Test sandbox container ID: ' CID
[[ $CID =~ ^[a-f0-9]{12,64}$ ]]
docker inspect -f '{{.Image}} {{.Config.User}} {{.HostConfig.NetworkMode}} {{json .HostConfig.CapDrop}} {{json .HostConfig.SecurityOpt}} {{.HostConfig.PidsLimit}} {{.HostConfig.Memory}}' "$CID"
~~~

Для TF-014 ожидать K, для остальных S, непривилегированного пользователя, сеть none, сброс ALL, no-new-privileges и лимиты. Выйти, войти снова и сверить сохранённый прогресс. Проверить существующие права и доступность других направлений без изменения чужих записей. Открыть общий вход только после успешной проверки. При отклонении оставить окно закрытым.

### 6. Откат без миграций

Использовать при неудаче после начала обслуживания. Если SSM переподключилась, вернуть рабочий каталог, функции prod, ops, slot_count и empty_sessions из шага 1, переменные E и BACKUP_DIR. Не повторять подготовку. При работающем API дождаться нуля сессий, при недоступном API независимо подтвердить отсутствие активных песочниц до продолжения. Не терять новые попытки. При изменении схемы остановиться и вызвать отдельную процедуру восстановления по §7.2 B.

~~~bash
set -euo pipefail
OLD=$(cat "$E/previous-commit")
test "$OLD" = 0503267b0ea615e8ed63e2fa90dcb85280a2206f
git diff --exit-code "$OLD" HEAD -- services/progress/migrations
test "$(wc -l < "$E/images")" -eq 5
running=$(prod ps --status running -q api)
if [[ -n $running ]]; then empty_sessions; prod stop api; fi
umask 022
git checkout --detach "$OLD"
npm ci
umask 077
cp -p "$E/env.previous" .env
while read -r ref id keep; do
  test "$(docker image inspect -f '{{.Id}}' "$keep")" = "$id"
  if [[ $(docker image inspect -f '{{.Id}}' "$ref" 2>/dev/null || true) != "$id" ]]; then
    [[ $ref != *@* ]]
    docker image tag "$keep" "$ref"
  fi
done <"$E/images"
make production-config-check
make production-preflight ARGS="--backup-dir $BACKUP_DIR --report $E/rollback.txt"
prod up -d --no-deps --no-build --pull never --wait --wait-timeout 900 sandboxd api terminal web
make private-beta-smoke ARGS="--report-dir $E/rollback"
ops status
prod exec -T api sh -ec 'test "$(find /app/labs/terraform -name lab.yaml | wc -l)" -eq 13'
~~~

Повторить вход и проверку прежних прав, истории и доступности. Не открывать общий доступ при сбое. Сохранить E под ограниченными правами, поскольку env.previous содержит секреты. Для этого изменения откат приложения не требует замены базы данных.
