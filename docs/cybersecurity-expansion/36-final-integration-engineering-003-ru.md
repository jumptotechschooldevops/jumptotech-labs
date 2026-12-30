# CYBER-003 — Финальная интеграционная инженерия (cyber-release-003/final-integration)

Дата: 2026-12-30
Ветка: `cyber-release-003/final-integration`
Базовая точка: `origin/cyber-release-002/clean` @ `ea755b8b69fe6992923f5b37f5e0e67683f568e9` (PR #232)
Сравнение: `origin/cyber-release-001/candidate-v1` @ `1a29f4aece4ad04d4de91fb0f7d6adaa4f8d1a86` (PR #231)
Общий предок (merge-base): `a46d99df8c2f8564d81b6c5e3686366c94958b7b`

## Фаза 1 — Сверка источников

Подтверждено через `gh pr view 231|232` — оба PR открыты, HEAD SHA совпадают с
указанными в задаче ссылками. Инвентаризация: обе ветки содержат все 60
лабораторных `labs/cybersecurity/cyb-001..cyb-060` плюс `track.yaml` (61 запись).

### Полнотекстовое сравнение labs/cybersecurity между #231 и #232

Отличаются только 7 файлов (во всех остальных 54 лабораториях текст идентичен):

- `cyb-001.../lab.yaml`, `cyb-001.../setup/seed.sh`
- `cyb-004.../lab.yaml`, `cyb-005.../lab.yaml`, `cyb-008.../lab.yaml`,
  `cyb-009.../lab.yaml`, `cyb-014.../lab.yaml`

Результат построчного разбора: по всем 7 файлам версия в #232 **строже и
безопаснее**, чем в #231:

1. **CYB-001 (критично)**: seed-данные #231 на HEAD по-прежнему содержат
   правдоподобный "живой" секрет (`API_SIGNING_KEY=sk_live_9f2c7a1b4e6d8c3a`,
   `DATABASE_PASSWORD=Spr1ng2026!`) — формат реального ключа Stripe live-key.
   Ветка #232 (коммит `6f58bfe0`) заменила их на явно учебные значения
   (`FICTIONAL_TRAINING_KEY_NOT_REAL_0000`,
   `TRAINING-FICTIONAL-PASSWORD-0001`) и в `lab.yaml`, и в `setup/seed.sh`
   согласованно. #231 эту замену не донёс до HEAD.
2. **CYB-004/005/008/009/014**: #231 на HEAD использует общий шаблон
   инструкции для instructor-note ("submit a separate note with record IDs
   and times…"), который для части этих лабораторий технически неверен —
   в их доказательной базе нет ни record ID, ни временных меток. #232
   (коммиты `6f58bfe0`, `dedc88f0`) заменила шаблон на текст, адресный для
   каждой лабы.

### Остальные 8 lab.yaml из коммита 1a29f4ae (#231, "faculty-audit defects")

CYB-012, CYB-017, CYB-021, CYB-035, CYB-036, CYB-050 — побайтово идентичны
между #231 и #232: эти исправления уже присутствуют в #232 (наследованы при
построении "чистой" ветки от main). CYB-005 и CYB-009 входят в список выше
(п. 2) — различие по этим файлам из разряда instructor-note, а конкретные
правки из 1a29f4ae (например, явные команды `usermod` для CYB-005, явная
строка sudoers-грамматики для CYB-009) уже были в базовой точке и
идентичны в обеих ветках.

**Вывод Фазы 1: обучающие исправления из #231 для cybersecurity-лабораторий
уже присутствуют в #232 — переносить на #232 нечего. #232 дополнительно
устраняет дефект безопасности (живой на вид секрет), которого нет в #231.**

### Вне labs/cybersecurity: несвязанные изменения в #231 (не переносятся)

`git diff --name-status origin/cyber-release-002/clean origin/cyber-release-001/candidate-v1 -- . ':!labs/cybersecurity'`
даёт 399 изменённых файлов. Это полностью посторонний функционал,
накопленный в #231 (ветка давно разошлась с main и тянет историю
OpenTofu/Terraform-релиза и отдельных эпиков):

- `apps/.../certification/*`, `apps/web/src/certification/*` — центр
  сертификации (не относится к cybersecurity-треку)
- `apps/.../assignments*.ts`, `docs/assignment-management/*` (20+ файлов +
  скриншоты) — подсистема заданий/групп
- `content/terraform-certification/*`, `docs/terraform-certification/*`
  (40+ файлов) — учебный контент Terraform-сертификации
- `release-opentofu/*` — удаления/добавления в нативном OpenTofu-раннере
- изменения в 50 файлах `labs/terraform/*/lab.yaml`

По прямому указанию задачи (`Avoid transferring unrelated features from
#231`) ни один из этих файлов не переносится в `cyber-release-003`.

## Фаза 2 — Реализация

Изолированное рабочее пространство: переиспользован существующий `git
worktree` `/Users/aisalkyn/jtt-cyber-release-002-clean` (уже отслеживал
`cyber-release-002/clean` на нужном SHA) — новый worktree не создавался,
общий рабочий каталог (`jtt-cyber-release-001-candidate`) не затронут и не
переключался.

Создана ветка `cyber-release-003/final-integration` от
`origin/cyber-release-002/clean`.

**Подтверждённых интеграционных дефектов, требующих правки кода, не
найдено** — см. Фазу 3. Авторизация и прогресс (`apps/api/src/auth/*`,
`services/progress/*`), преподавательский доступ
(`instructor-protected/`, `grading_mode: instructor_review`) и границы
доступа к курсу не изменялись: правки не требовались, полностью
сохранены как в #232.

## Фаза 3 — Исполняемое тестирование

Все команды выполнены в
`/Users/aisalkyn/jtt-cyber-release-002-clean` (node v22.23.2, npm 10.9.8).

```
npm run validate:labs
→ 214 labs registered from 214 lab.yaml files; 0 errors, 0 warnings

npx vitest run services/verifier/test/cybersecurity.test.ts \
  apps/api/test/cyber-materials.test.ts \
  apps/api/test/cyber-materials-relocation.test.ts
→ 3 test files, 106/106 passed

npx vitest run services/observability/test/documentation-contract.test.ts \
  apps/api/test/learning-paths-api.test.ts \
  services/lab-orchestrator/test/learning-paths.test.ts \
  services/lab-orchestrator/test/container-provider.test.ts
→ 4 test files, 93/93 passed

npx vitest run test/catalog-api.test.ts --root apps/api
→ 33/33 passed (catalog-runtime-integration.test.ts skipped: needs
  RUN_INTEGRATION_TESTS=1 + Docker, не входит в lightweight-прогон)

npx vitest run test/navigation.test.tsx --root apps/web
→ 7/7 passed

npm run build --workspaces --if-present
→ @jumptotech/web build OK (vite 6.4.6, 85 modules)

npm run typecheck
→ 0 ошибок по всем 10 workspace-пакетам (api, web, lab-orchestrator,
  observability, progress, sandboxd, terminal, verifier, test-support, e2e)
  + scripts

npm run test   (полный lightweight-прогон по всем workspace)
→ api: 1047 passed | 196 skipped
→ web: 339 passed (0 failed; выведенные в stderr React error-boundary
  трассировки — ожидаемый вывод тестов на обработку ошибок, не сбои)
→ lab-orchestrator: 1573 passed | 296 skipped
→ observability: 1063 passed | 39 skipped
→ progress: 131 passed | 2 skipped
→ sandboxd: 180 passed | 7 skipped
→ terminal: 261 passed | 36 skipped
→ verifier: 2528 passed
ИТОГО: 7122 пройдено, 0 провалено, 576 пропущено (integration/DB/Docker —
  требуют отдельной инфраструктуры, не дублируются по инструкции задачи)
```

Проверка некорректных конфигураций, отсутствующих ссылок и навигации —
покрыта штатно: `validate-labs.ts` (0/0), `documentation-contract.test.ts`
(структура docs/README.md), `catalog-api.test.ts` и `navigation.test.tsx`
(маршрутизация фронтенда/бэкенда, обнаружение лаб, навигация по курсу) —
всё зелёное, отдельных дефектов не выявлено.

## Фаза 4 — Поставка

- **Исправленный изолированный кандидат**: ветка
  `cyber-release-003/final-integration`, по содержимому идентична
  `cyber-release-002/clean` (PR #232) — дефектов, требующих правки кода,
  не подтверждено; единственное отличие — данный отчёт.
- **Регрессионные тесты**: см. Фазу 3, полностью пройдены.
- **Точное сравнение источников**: см. Фазу 1.
- **Оставшиеся блокеры**: нет для объёма данной задачи (только
  интеграционные правки исходников). `catalog-runtime-integration.test.ts`
  и DB/Docker-интеграционные прогоны не выполнялись — вне lightweight-
  объёма и ранее покрыты отдельными кампаниями (CYBER-004/CYBER-005,
  отдельное владение).
- **Команды воспроизведения**: приведены выше дословно.

Production hold соблюдён: push выполнен исключительно в
`cyber-release-003/final-integration`; другие PR-ветки, main, инфраструктура
Terraform/OpenTofu и Career AI не затрагивались.
