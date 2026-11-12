-- MIGRATION_ID: 2026-11-12-001-sns-operation-norms
-- Add SNS-specific defaults without changing existing transport operations.
INSERT INTO RRL_TRANSPORT_NORMS (ID, OPERATION_CODE, DURATION_MIN, PER_UNIT, COMMENT_TXT)
SELECT SEQ_TRANSPORT_NORMS.NEXTVAL, s.code, s.minutes, s.per_unit, s.description
FROM (
  SELECT 'SNS_ARRIVAL_LEAD' code, 10 minutes, 0 per_unit, 'СНС: прибытие заранее, мин' description FROM dual UNION ALL
  SELECT 'SNS_CLIENT_DOCUMENTS', 20, 0, 'СНС: передача документов клиенту, мин' FROM dual UNION ALL
  SELECT 'SNS_CLIENT_UNLOAD', 30, 0, 'СНС: разгрузка на точке, мин' FROM dual UNION ALL
  SELECT 'SNS_CLIENT_DEPART_DOCS', 20, 0, 'СНС: отъезд и получение документов, мин' FROM dual UNION ALL
  SELECT 'SNS_LOAD_PALLETS', 30, 0, 'СНС: погрузка на паллетах до 33 мест, мин' FROM dual UNION ALL
  SELECT 'SNS_LOAD_12_BOXES', 1, 1, 'СНС: минут на каждые 12 коробов табака навалом' FROM dual UNION ALL
  SELECT 'SNS_LOAD_ORDER', 4, 1, 'СНС: минут на заказ при погрузке табака' FROM dual UNION ALL
  SELECT 'SNS_LOAD_EXTRA_ADDRESS', 4, 1, 'СНС: минут на дополнительный адрес при погрузке табака' FROM dual
) s
WHERE NOT EXISTS (SELECT 1 FROM RRL_TRANSPORT_NORMS n WHERE n.OPERATION_CODE=s.code);

MERGE INTO RRL_SCHEMA_MIGRATIONS d
USING (SELECT '2026-11-12-001-sns-operation-norms' migration_id FROM dual) s
ON (d.MIGRATION_ID=s.migration_id)
WHEN NOT MATCHED THEN INSERT (MIGRATION_ID, DESCRIPTION, APPLIED_AT, APPLIED_BY, SCRIPT_NAME, ROLLBACK_SCRIPT, STATUS)
VALUES (s.migration_id, 'SNS loading and customer service norms', SYSDATE, USER, '001_apply.sql', '001_rollback.sql', 'APPLIED')
WHEN MATCHED THEN UPDATE SET d.STATUS='APPLIED', d.APPLIED_AT=SYSDATE, d.APPLIED_BY=USER;
COMMIT;
