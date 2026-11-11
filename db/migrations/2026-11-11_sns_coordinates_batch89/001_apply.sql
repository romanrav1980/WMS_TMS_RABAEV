-- MIGRATION_ID: 2026-11-11-sns-coordinates-batch89; mode: apply; source snapshot is snapshot.json.
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
DECLARE
  TYPE rec IS RECORD (st VARCHAR2(255), addr VARCHAR2(255), old_lat NUMBER, old_lon NUMBER, new_lat NUMBER, new_lon NUMBER, trip NUMBER);
  TYPE arr IS TABLE OF rec INDEX BY PLS_INTEGER;
  v arr;
  n NUMBER; lat NUMBER; lon NUMBER; trip NUMBER; dummy VARCHAR2(255);
BEGIN
  v(1).st := 'SNSD-DRI-242790442';
  v(1).addr := 'SNSD-Элемент-трейд ООО-849';
  v(1).old_lat := 55.7558;
  v(1).old_lon := 37.6173;
  v(1).new_lat := 61.085886;
  v(1).new_lon := 72.696692;
  v(2).st := 'SNSD-DRI-244336240';
  v(2).addr := 'SNSD-Элемент-трейд ООО-1438';
  v(2).old_lat := 55.7558;
  v(2).old_lon := 37.6173;
  v(2).new_lat := 61.085886;
  v(2).new_lon := 72.696692;
  v(3).st := 'SNSD-DRI-45681893-4607070198253';
  v(3).addr := 'SNSD-РЦ МЕТРО Кэш энд Керри-1065';
  v(3).old_lat := 55.7558;
  v(3).old_lon := 37.6173;
  v(3).new_lat := 56.960701;
  v(3).new_lon := 60.668477;
  v(4).st := 'SNSD-DRI-45685229-4607070198253';
  v(4).addr := 'SNSD-РЦ МЕТРО Кэш энд Керри-1616';
  v(4).old_lat := 55.7558;
  v(4).old_lon := 37.6173;
  v(4).new_lat := 56.960701;
  v(4).new_lon := 60.668477;
  v(5).st := 'SNSD-DRI-7712431564';
  v(5).addr := 'SNSD-РЦ Х Воронеж Алкоголь-861';
  v(5).old_lat := 51.6755;
  v(5).old_lon := 39.2089;
  v(5).new_lat := 51.818572;
  v(5).new_lon := 39.205586;
  v(6).st := 'SNSD-DRI-7714341912';
  v(6).addr := 'SNSD-РЦ 5 Нижний Новгород-1171';
  v(6).old_lat := 55.7558;
  v(6).old_lon := 37.6173;
  v(6).new_lat := 56.257628;
  v(6).new_lon := 43.509541;
  v(7).st := 'SNSD-DRI-7716159880';
  v(7).addr := 'SNSD-РЦ Х Воронеж Алкоголь-1465';
  v(7).old_lat := 51.6755;
  v(7).old_lon := 39.2089;
  v(7).new_lat := 51.818572;
  v(7).new_lon := 39.205586;
  v(8).st := 'SNSD-DRI-7718024451';
  v(8).addr := 'SNSD-РЦ Х Воронеж Алкоголь-1736';
  v(8).old_lat := 51.6755;
  v(8).old_lon := 39.2089;
  v(8).new_lat := 51.818572;
  v(8).new_lon := 39.205586;
  v(9).st := 'SNSD-DRI-ЯЛ261074824';
  v(9).addr := 'SNSD-ООО "Яндекс.Лавка"-846';
  v(9).old_lat := 55.7558;
  v(9).old_lon := 37.6173;
  v(9).new_lat := 55.611018;
  v(9).new_lon := 49.420036;
  v(10).st := 'SNSD-DRI-ЯЛ261101213';
  v(10).addr := 'SNSD-ООО "Яндекс.Лавка"-1138';
  v(10).old_lat := 55.7558;
  v(10).old_lon := 37.6173;
  v(10).new_lat := 55.611018;
  v(10).new_lon := 49.420036;
  v(11).st := 'SNSD-DRI-ЯЛ261128826';
  v(11).addr := 'SNSD-ООО "Яндекс.Лавка"-1436';
  v(11).old_lat := 55.7558;
  v(11).old_lon := 37.6173;
  v(11).new_lat := 55.611018;
  v(11).new_lon := 49.420036;
  v(12).st := 'SNSD-DRI-ЯЛ261153968';
  v(12).addr := 'SNSD-ООО "Яндекс.Лавка"-1726';
  v(12).old_lat := 55.7558;
  v(12).old_lon := 37.6173;
  v(12).new_lat := 55.611018;
  v(12).new_lon := 49.420036;
  v(13).st := 'SNSD-DRI-ЯЛ261181513';
  v(13).addr := 'SNSD-ООО "Яндекс.Лавка"-1981';
  v(13).old_lat := 55.7558;
  v(13).old_lon := 37.6173;
  v(13).new_lat := 55.611018;
  v(13).new_lon := 49.420036;
  v(14).st := 'SNSD-TOB-54355806';
  v(14).addr := 'SNSD-ООО "Торговая Компания Лето"-62';
  v(14).old_lat := 55.7558;
  v(14).old_lon := 37.6173;
  v(14).new_lat := 53.0849153;
  v(14).new_lon := 50.1544309;
  v(15).st := 'SNSD-TOB-54477180';
  v(15).addr := 'SNSD-ООО "Торговая Компания Лето"-251';
  v(15).old_lat := 55.7558;
  v(15).old_lon := 37.6173;
  v(15).new_lat := 53.0849153;
  v(15).new_lon := 50.1544309;
  v(16).st := 'SNSD-TOB-54601238';
  v(16).addr := 'SNSD-ООО "Торговая Компания Лето"-394';
  v(16).old_lat := 55.7558;
  v(16).old_lon := 37.6173;
  v(16).new_lat := 53.0849153;
  v(16).new_lon := 50.1544309;
  v(17).st := 'SNSD-TOB-54722391';
  v(17).addr := 'SNSD-ООО "Торговая Компания Лето"-564';
  v(17).old_lat := 55.7558;
  v(17).old_lon := 37.6173;
  v(17).new_lat := 53.0849153;
  v(17).new_lon := 50.1544309;
  v(18).st := 'SNSD-TOB-54845629';
  v(18).addr := 'SNSD-ООО "Торговая Компания Лето"-708';
  v(18).old_lat := 55.7558;
  v(18).old_lon := 37.6173;
  v(18).new_lat := 53.0849153;
  v(18).new_lon := 50.1544309;
  v(19).st := 'SNSD-TOB-7712431565';
  v(19).addr := 'SNSD-РЦ Х Воронеж Алкоголь-54';
  v(19).old_lat := 51.6755;
  v(19).old_lon := 39.2089;
  v(19).new_lat := 51.818572;
  v(19).new_lon := 39.205586;
  v(20).st := 'SNSD-TOB-7714319539';
  v(20).addr := 'SNSD-РЦ Х Воронеж Алкоголь-242';
  v(20).old_lat := 51.6755;
  v(20).old_lon := 39.2089;
  v(20).new_lat := 51.818572;
  v(20).new_lon := 39.205586;
  v(21).st := 'SNSD-TOB-7714341915';
  v(21).addr := 'SNSD-РЦ 5 Нижний Новгород-267';
  v(21).old_lat := 55.7558;
  v(21).old_lon := 37.6173;
  v(21).new_lat := 56.257628;
  v(21).new_lon := 43.509541;
  v(22).st := 'SNSD-TOB-7716159882';
  v(22).addr := 'SNSD-РЦ Х Воронеж Алкоголь-409';
  v(22).old_lat := 51.6755;
  v(22).old_lon := 39.2089;
  v(22).new_lat := 51.818572;
  v(22).new_lon := 39.205586;
  v(23).st := 'SNSD-TOB-7718024455';
  v(23).addr := 'SNSD-РЦ Х Воронеж Алкоголь-553';
  v(23).old_lat := 51.6755;
  v(23).old_lon := 39.2089;
  v(23).new_lat := 51.818572;
  v(23).new_lon := 39.205586;
  v(24).st := 'SNSD-TOB-7719206820';
  v(24).addr := 'SNSD-РЦ 5 Нижний Новгород-683';
  v(24).old_lat := 55.7558;
  v(24).old_lon := 37.6173;
  v(24).new_lat := 56.257628;
  v(24).new_lon := 43.509541;
  v(25).st := 'SNSD-TOB-7719917277';
  v(25).addr := 'SNSD-РЦ Х Воронеж Алкоголь-697';
  v(25).old_lat := 51.6755;
  v(25).old_lon := 39.2089;
  v(25).new_lat := 51.818572;
  v(25).new_lon := 39.205586;
  v(26).st := 'SNSD-TOB-ЦО-07154912';
  v(26).addr := 'SNSD-ООО Альбион-2002-43';
  v(26).old_lat := 55.7558;
  v(26).old_lon := 37.6173;
  v(26).new_lat := 48.372457;
  v(26).new_lon := 135.062937;
  v(27).st := 'SNSD-TOB-ЦО-07358498';
  v(27).addr := 'SNSD-ООО Альбион-2002-231';
  v(27).old_lat := 55.7558;
  v(27).old_lon := 37.6173;
  v(27).new_lat := 48.372457;
  v(27).new_lon := 135.062937;
  v(28).st := 'SNSD-TOB-ЦО-07435935';
  v(28).addr := 'SNSD-ООО Альбион-2002-263';
  v(28).old_lat := 55.7558;
  v(28).old_lon := 37.6173;
  v(28).new_lat := 48.372457;
  v(28).new_lon := 135.062937;
  v(29).st := 'SNSD-TOB-ЦО-07450063';
  v(29).addr := 'SNSD-ООО Альбион-2002-277';
  v(29).old_lat := 55.7558;
  v(29).old_lon := 37.6173;
  v(29).new_lat := 48.372457;
  v(29).new_lon := 135.062937;
  v(30).st := 'SNSD-TOB-ЦО-07630745';
  v(30).addr := 'SNSD-ООО Альбион-2002-406';
  v(30).old_lat := 55.7558;
  v(30).old_lon := 37.6173;
  v(30).new_lat := 48.372457;
  v(30).new_lon := 135.062937;
  v(31).st := 'SNSD-TOB-ЦО-07852194';
  v(31).addr := 'SNSD-ООО Альбион-2002-578';
  v(31).old_lat := 55.7558;
  v(31).old_lon := 37.6173;
  v(31).new_lat := 48.372457;
  v(31).new_lon := 135.062937;
  v(32).st := 'SNSD-TOB-ЦО-08049789';
  v(32).addr := 'SNSD-ООО Альбион-2002-720';
  v(32).old_lat := 55.7558;
  v(32).old_lon := 37.6173;
  v(32).new_lat := 48.372457;
  v(32).new_lon := 135.062937;
  v(1).trip := NULL;
  v(2).trip := NULL;
  v(3).trip := NULL;
  v(4).trip := NULL;
  v(5).trip := NULL;
  v(6).trip := NULL;
  v(7).trip := NULL;
  v(8).trip := NULL;
  v(9).trip := NULL;
  v(10).trip := NULL;
  v(11).trip := NULL;
  v(12).trip := NULL;
  v(13).trip := NULL;
  v(14).trip := NULL;
  v(15).trip := NULL;
  v(16).trip := NULL;
  v(17).trip := NULL;
  v(18).trip := NULL;
  v(19).trip := NULL;
  v(20).trip := NULL;
  v(21).trip := NULL;
  v(22).trip := NULL;
  v(23).trip := NULL;
  v(24).trip := NULL;
  v(25).trip := NULL;
  v(26).trip := NULL;
  v(27).trip := NULL;
  v(28).trip := NULL;
  v(29).trip := NULL;
  v(30).trip := NULL;
  v(31).trip := NULL;
  v(32).trip := NULL;
  IF SYS_CONTEXT('USERENV','CURRENT_SCHEMA') <> 'RABAEV' OR
     SYS_CONTEXT('USERENV','SESSION_USER') <> 'RABAEV' OR
     UPPER(SYS_CONTEXT('USERENV','DB_NAME')) <> 'ORCL' OR
     LOWER(SYS_CONTEXT('USERENV','SERVICE_NAME')) <> 'orcl' THEN
    RAISE_APPLICATION_ERROR(-20001,'Wrong Oracle target');
  END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-coordinates-batch89' AND STATUS='APPLIED';
  IF n=1 THEN
    SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('2026-11-11-sns-coordinates-batch1','2026-11-11-sns-coordinates-batch2','2026-11-11-sns-coordinates-batch3','2026-11-11-sns-coordinates-batch4','2026-11-11-sns-coordinates-batch5','2026-11-11-sns-coordinates-batch6','2026-11-11-sns-5post-gln-correction','2026-11-11-sns-coordinates-batch7','2026-11-11-sns-auchan-gln-correction') AND STATUS='APPLIED';
    IF n<>9 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches and corrections must remain applied'); END IF;
    FOR i IN 1..v.COUNT LOOP
      SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS WHERE ST_NUMBER=v(i).st;
      IF n<>1 THEN RAISE_APPLICATION_ERROR(-20005,'ST not unique'); END IF;
      SELECT COUNT(*) INTO n FROM RRL_ADDR WHERE ADDR=v(i).addr;
      IF n<>1 THEN RAISE_APPLICATION_ERROR(-20008,'Address not unique'); END IF;
      SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS p JOIN RRL_ADDR a ON a.ADDR=p.ADDR
       WHERE p.ST_NUMBER=v(i).st AND p.ADDR=v(i).addr AND a.SHIROTA=v(i).new_lat AND a.DOLGOTA=v(i).new_lon;
      IF n<>1 THEN RAISE_APPLICATION_ERROR(-20016,'Applied snapshot changed'); END IF;
    END LOOP;
    RETURN;
  END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-coordinates-batch89'
    AND STATUS='ABSENT';
  IF 'ABSENT'='ABSENT' THEN
    SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-coordinates-batch89';
    IF n<>0 THEN RAISE_APPLICATION_ERROR(-20002,'Migration already recorded'); END IF;
  ELSIF n<>1 THEN RAISE_APPLICATION_ERROR(-20003,'Migration not applied'); END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('2026-11-11-sns-confirmed-coordinates-v1','2026-11-11-sns-confirmed-coordinates-v2') AND STATUS='APPLIED';
  IF n<>0 THEN RAISE_APPLICATION_ERROR(-20012,'Prior migration applied; reconcile snapshots'); END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('2026-11-11-sns-coordinates-batch1','2026-11-11-sns-coordinates-batch2','2026-11-11-sns-coordinates-batch3','2026-11-11-sns-coordinates-batch4','2026-11-11-sns-coordinates-batch5','2026-11-11-sns-coordinates-batch6','2026-11-11-sns-5post-gln-correction','2026-11-11-sns-coordinates-batch7','2026-11-11-sns-auchan-gln-correction') AND STATUS='APPLIED';
  IF n<>9 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches and corrections must remain applied'); END IF;
  FOR i IN 1..v.COUNT LOOP
    IF v(i).st NOT LIKE 'SNSD-%' OR v(i).addr NOT LIKE 'SNSD-%' THEN
      RAISE_APPLICATION_ERROR(-20004,'Outside SNS fixture');
    END IF;
    SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS WHERE ST_NUMBER=v(i).st;
    IF n<>1 THEN RAISE_APPLICATION_ERROR(-20005,'ST not unique'); END IF;
    SELECT ADDR,TRANSTASK_ID INTO dummy,trip FROM RRL_SBORKA_PALLETS WHERE ST_NUMBER=v(i).st FOR UPDATE WAIT 5;
    IF dummy IS NULL OR dummy<>v(i).addr THEN RAISE_APPLICATION_ERROR(-20006,'ST address changed'); END IF;
    IF (trip IS NULL AND v(i).trip IS NOT NULL) OR (trip IS NOT NULL AND v(i).trip IS NULL) OR (trip IS NOT NULL AND v(i).trip IS NOT NULL AND trip<>v(i).trip) THEN RAISE_APPLICATION_ERROR(-20013,'Trip assignment changed'); END IF;
    SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS WHERE ADDR=v(i).addr;
    IF n<>1 THEN RAISE_APPLICATION_ERROR(-20007,'Address shared with another ST'); END IF;
    SELECT COUNT(*) INTO n FROM RRL_ADDR WHERE ADDR=v(i).addr;
    IF n<>1 THEN RAISE_APPLICATION_ERROR(-20008,'Address not unique'); END IF;
    SELECT SHIROTA,DOLGOTA INTO lat,lon FROM RRL_ADDR WHERE ADDR=v(i).addr FOR UPDATE WAIT 5;
    IF (lat IS NULL AND v(i).old_lat IS NOT NULL) OR
       (lat IS NOT NULL AND v(i).old_lat IS NULL) OR
       (lat IS NOT NULL AND v(i).old_lat IS NOT NULL AND lat<>v(i).old_lat) OR
       (lon IS NULL AND v(i).old_lon IS NOT NULL) OR
       (lon IS NOT NULL AND v(i).old_lon IS NULL) OR
       (lon IS NOT NULL AND v(i).old_lon IS NOT NULL AND lon<>v(i).old_lon) THEN
      RAISE_APPLICATION_ERROR(-20009,'Coordinates changed since snapshot');
    END IF;
    SELECT COUNT(*) INTO n FROM RRL_ADDR_DISTANCE_MATRIX WHERE FROM_ADDR=v(i).addr OR TO_ADDR=v(i).addr;
    IF n<>0 THEN RAISE_APPLICATION_ERROR(-20011,'Address has matrix pairs; inspect and invalidate separately'); END IF;
  END LOOP;

  FOR i IN 1..v.COUNT LOOP
    UPDATE RRL_ADDR SET SHIROTA=v(i).new_lat, DOLGOTA=v(i).new_lon
     WHERE ADDR=v(i).addr;
    IF SQL%ROWCOUNT <> 1 THEN RAISE_APPLICATION_ERROR(-20010,'Address update count'); END IF;
  END LOOP;
  MERGE INTO RRL_SCHEMA_MIGRATIONS m
  USING (SELECT '2026-11-11-sns-coordinates-batch89' id FROM dual) s ON (m.MIGRATION_ID=s.id)
  WHEN MATCHED THEN UPDATE SET m.STATUS='APPLIED', m.APPLIED_AT=SYSDATE, m.APPLIED_BY=USER
  WHEN NOT MATCHED THEN INSERT (MIGRATION_ID,DESCRIPTION,APPLIED_AT,APPLIED_BY,SCRIPT_NAME,ROLLBACK_SCRIPT,STATUS)
  VALUES (s.id,'SNS map matched coordinate snapshot',SYSDATE,USER,'001_apply.sql','002_rollback.sql','APPLIED');
  COMMIT;

  DBMS_OUTPUT.PUT_LINE('apply: 32 SNS coordinates checked');
EXCEPTION WHEN OTHERS THEN
  ROLLBACK;
  RAISE;
END;
/
