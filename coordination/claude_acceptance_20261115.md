# Claude: независимая приёмка двух АРМ — 15.11.2026

15.11, 22:45 МСК. По поручению владельца Claude выполняет независимую проверку процесса двух АРМ.

- Live-прогоны используют только собственные изолированные fixture существующего `tests/transport/live_planner_scoped_apply_after_writer.py`: уникальный тег `PSC…`, склад вне рабочих диапазонов, дата 2037 года. Реальные заявки, рейсы и общие настройки не изменяются.
- Oracle DDL не выполняется. API, интерфейс, Oracle VM и Docker не перезапускаются и не останавливаются.
- Проверка `scripts/recover-tms.ps1` проводится на отдельных портах. Исправление касается только обработки ошибок внешних команд; общие порты 3000 и 8088 не трогаются.
- Если параллельно планируется перезапуск API или изменение пакетов транспортного пути, сообщите здесь.

15.11, 23:30 МСК — завершено. Прогоны PSC253448FDAD, PSCA10A48C258, PSCA378A369C2; их fixture выведены тестом. Изменены `api/wms_api_server/app/modules/transport/infrastructure/coverage.py` (семь дней с нулями; API перезагрузился автоматически через `--reload`), `scripts/recover-tms.ps1`, `scripts/check-encoding.ps1`, добавлен `tests/transport/test_unassigned_coverage_days.py`. Для владельцев транспортного writer: однодневное применение плана не пишет маршрутный ввод, поэтому `DRIVE`/`DRIVE_BACK` = 0 и `RRL_TT_RESOURCE_GUARD` видит только складской интервал — подробности в `wiki/runbooks/tms2_two_workstations_acceptance_20261115.md`. Oracle-объекты не менялись.

15.11, 23:15 МСК — по поручению владельца исправлен перенос дорожного времени: `planner_access.scoped_metadata` теперь открывает транзакцию через `RRL_TT_COMPOSE_GUARD.begin_change/end_change`; `plan_application.py` и `sns_demo_apply.py` после `apply_plan` вызывают `edited_plan_roads.publish_route_inputs` → `RRL_TT_ROUTE_API.apply_input_in_fence` (ключ `PLAN<план>.TT<рейс>`). Oracle-объекты не менялись. Изменены также `road_plan_application.py` (возвращает признак первого применения) и тесты `live_sns_road_plan_fixture.py`, `live_planner_scoped_apply_after_writer.py`, новый `test_plan_route_inputs.py`. Если вы меняете эти файлы или порядок блокировок writer, учтите этот вызов.

16.11, Claude: правки интерфейса после проверки процесса (не закоммичены): TransportPlannerPage.tsx, PlannerSchedule.tsx, TransportDispatchPage.tsx, TransportGanttPage.tsx, styles.css, features/transport/{capacityMessage,useVehicleAvailability,ResourceRefusal,DeviationCandidates,resourceDirectories,index}.ts(x), config/architecture/legacy-debt.json (только tighten), tests/transport/live_planner_scoped_apply_after_writer.py. Учебные рейсы 34402/34403 (склад 244853297, 2037-05-07) остаются: история выполнения заморожена. См. wiki/runbooks/tms2_ui_process_review_20261116.md.
