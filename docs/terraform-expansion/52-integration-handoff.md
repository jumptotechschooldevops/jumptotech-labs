# 52. Передача на интеграцию

Срез 24.12.2026. Соседний jtt-terraform-certification прочитан без изменений. Ветка feat/assignment-management содержит 5831546f и незакоммиченные изменения. Общая база учебных материалов 99f6b232. Перед объединением повторить сравнение с зафиксированной версией соседней ветки.

| Компонент | Контракт и проверка после объединения |
|---|---|
|Terraform Certification Center|apps/web/src/certification/Center.tsx получает completed и total из progress.tracks по terraform. Проверить знаменатель 50, переходы к TF-036–050 и рекомендации в scripts/terraform-certification/learning.py. Не смешивать сдачу экзамена и лабораторные.|
|Assignment Management|В соседнем apps/api/src/assignments.ts фильтр исключает TF-014. trusted содержит только LINUX-001…003. Для Terraform использовать Hybrid или Instructor с проверкой доступности. Не расширять trusted автоматически по колонке F.|
|Student Progress|Проверить apps/web/src/pages/ProgressPage.tsx и services/progress. Для существующего студента сохранить пройденные ID, пересчитать долю при увеличении знаменателя и исключить двойной зачёт повторной сдачи. Сохранить миграции 011_certification.sql и 012_assignments.sql, проверить номера и тесты миграций.|
|Automatic grading|apps/api/src/routes/sessions.ts вызывает verifyLab. Соседний обработчик заданий читает lab_attempts со статусом PASSED, положительным check_count, session_id и временем до границы выборки. Проверить отказ для незавершённой попытки и раздельный учёт балла преподавателя.|
|Instructor Dashboard|Сверить ClassroomPage.tsx, ClassroomStudentPage.tsx, ClassroomLabsPage.tsx и соседнюю Assignments.tsx в apps/web/src/pages. Сопоставить одну попытку в карточке студента, группе и экспорте. Проверить изоляцию разных групп и доступ преподавателя.|

## Места возможных конфликтов

Общие точки расширения — labs/learning-paths/devops-engineer.yaml, skills.yaml в том же каталоге и services/lab-orchestrator/test/learning-paths.test.ts. Сохранить порядок этапов и уникальность навыков. На просмотренном срезе прямого пересечения правок этих файлов с Certification Center не выявлено. При параллельных изменениях UI сверить App.tsx, AppShell.tsx, TrackPage.tsx и lib/router.ts, на API — app.ts и auth/policy.ts. Эта контрольная точка их не меняет. Слияние не моделировалось.

На отдельном локальном стенде проверить цепочку назначения, запуска, отказа на стартовом наборе, исправления, зачёта и отображения преподавателю. Отдельно проверить ручную оценку TF-050 и блокировку TF-014 до обновления образа.
