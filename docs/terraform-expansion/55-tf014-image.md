# 55. TF-014 — локальный образ и порядок выпуска

24 декабря 2026 года. Блокер воспроизводился на локальном jumptotech/lab-terraform:latest из-за отсутствия hashicorp/kubernetes в закрытом зеркале. Указатель latest до и после проверки — sha256:c670ba6986028788c940f47fe802ee740e819aa73b9eb9244f0f92aed197b559. Состояние production не проверялось.

## Сборка

Из корня репозитория при наличии Docker BuildKit и локального базового образа Linux с пользователем student. Использованный тег предназначен только для этой сборки. Для следующего опыта выбрать новое имя.

```sh
image=jumptotech/lab-terraform:tf008-5702964a
docker build -t "$image" - < infrastructure/docker/sandbox-terraform.Dockerfile
docker image inspect "$image" --format '{{.Id}} {{.Architecture}}'
docker run --pull=never --rm --network none --cap-drop ALL --security-opt no-new-privileges --cpus 1 --memory 512m "$image" sh -ec 'terraform version; find /opt/terraform/mirror -name "*.zip"'
```

| Параметр | Проверенное значение |
|---|---|
|Локальный ID образа|sha256:ed078504eb486bf6997d82a5da1c9d91c9b450b39cfb03051a88ad1e777073dc|
|Манифест linux/arm64 из BuildKit|sha256:231fa0470a5b2ebba7c5564a83394ff4cd5e5ac61dec9a48a5e7744cf11916e0|
|SANDBOX_LINUX_IMAGE|jumptotech/lab-linux:latest, sha256:f1d913e2125d6af5eec64195af21991f59ba12d4e70d47e15a3d540e92625743|
|Стадия tools|debian:bookworm-slim, sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c|
|TERRAFORM_VERSION|1.9.8, linux_arm64|
|LOCAL_PROVIDER_VERSION / RANDOM_PROVIDER_VERSION / KUBERNETES_PROVIDER_VERSION|2.5.2 / 3.6.3 / 2.31.0|

BuildKit использовал кеш слоёв. Холодная сборка требует доступа сборщика к Debian, репозиториям apt, releases.hashicorp.com и реестру провайдеров с адресами загрузок. Инструменты — ca-certificates, curl, unzip. Dockerfile сверяет SHA-256 архива CLI для amd64 или arm64 и использует terraform providers mirror для целевой платформы. TF_CLI_CONFIG_FILE указывает на /etc/terraform/cli.tfrc, прямое получение провайдеров исключено. Отдельный запуск с cap-drop ALL выдал предупреждение о записи в /etc/hosts. Работа CLI продолжилась без расширения прав.

## Допуск и откат для будущего оператора

1. Для архитектуры целевого пула выполнить чистую проверяемую сборку, сверить источники и подписи, просканировать зависимости и зафиксировать разрешённый digest. Локальный ID не является подтверждением публикации. amd64 в 008 не проверялся.
2. Сохранить прежнее значение TERRAFORM_SANDBOX_IMAGE и точный digest на каждом узле. Убедиться, что образ доступен локальному runtime. В overlay docker-compose.runtime.yml включить TERRAFORM_PROVIDER_ENABLED у API и задать TERRAFORM_SANDBOX_IMAGE явно. Для e2e последний overlay должен переопределить отключение Terraform в e2e/docker-compose.e2e.yml.
3. Сначала использовать изолированную контрольную среду. Оставить брокер sandboxd, ограничения сети и непривилегированного пользователя. TF-014 использует отсутствующий kubeconfig, реальный кластер не требуется. Проверить init, plan -out=plan.tfplan и show -json plan.tfplan > plan.json без apply. Контроль — отказ на старте и 10/10 после решения. Проверить TF-001 и TF-009 для остальных провайдеров.
4. При отказе init, нарушении изоляции или регрессии оценивания приостановить новые запуски Terraform, дождаться завершения текущих сессий, вернуть прошлую ссылку на образ в конфигурации API и перечитать конфигурацию пересозданием только соответствующего сервиса. Проверить новые сессии TF-001 и TF-009. Если в прежнем зеркале нет Kubernetes, оставить TF-014 недоступной. Не удалять состояния и прогресс.

В 008 не было публикации, замены общих тегов, выпуска или отката в общей среде.
