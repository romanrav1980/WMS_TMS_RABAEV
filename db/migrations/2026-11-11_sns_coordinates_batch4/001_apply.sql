-- MIGRATION_ID: 2026-11-11-sns-coordinates-batch4; mode: apply; source snapshot is snapshot.json.
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
DECLARE
  TYPE rec IS RECORD (st VARCHAR2(255), addr VARCHAR2(255), old_lat NUMBER, old_lon NUMBER, new_lat NUMBER, new_lon NUMBER, trip NUMBER);
  TYPE arr IS TABLE OF rec INDEX BY PLS_INTEGER;
  v arr;
  n NUMBER; lat NUMBER; lon NUMBER; trip NUMBER; dummy VARCHAR2(255);
BEGIN
  v(1).st := 'SNSD-DRI-Z210017067';
  v(1).addr := 'SNSD-ООО "Оазис" ИНН 0274192135 КПП 668545001-756';
  v(1).old_lat := 55.7558;
  v(1).old_lon := 37.6173;
  v(1).new_lat := 56.7569816;
  v(1).new_lon := 60.768503;
  v(2).st := 'SNSD-DRI-Z210017068';
  v(2).addr := 'SNSD-ООО "Оазис" ИНН 0274192135 КПП 668545001-782';
  v(2).old_lat := 55.7558;
  v(2).old_lon := 37.6173;
  v(2).new_lat := 56.7569816;
  v(2).new_lon := 60.768503;
  v(3).st := 'SNSD-DRI-Z210018285';
  v(3).addr := 'SNSD-ООО "Оазис" ИНН 0274192135 КПП 668545001-1165';
  v(3).old_lat := 55.7558;
  v(3).old_lon := 37.6173;
  v(3).new_lat := 56.7569816;
  v(3).new_lon := 60.768503;
  v(4).st := 'SNSD-DRI-Z210018570';
  v(4).addr := 'SNSD-ООО "Оазис" ИНН 0274192135 КПП 668545001-1248';
  v(4).old_lat := 55.7558;
  v(4).old_lon := 37.6173;
  v(4).new_lat := 56.7569816;
  v(4).new_lon := 60.768503;
  v(5).st := 'SNSD-DRI-Z210018571';
  v(5).addr := 'SNSD-ООО "Оазис" ИНН 0274192135 КПП 668545001-1288';
  v(5).old_lat := 55.7558;
  v(5).old_lon := 37.6173;
  v(5).new_lat := 56.7569816;
  v(5).new_lon := 60.768503;
  v(6).st := 'SNSD-DRI-Z210019554';
  v(6).addr := 'SNSD-ООО "Оазис" ИНН 0274192135 КПП 668545001-1609';
  v(6).old_lat := 55.7558;
  v(6).old_lon := 37.6173;
  v(6).new_lat := 56.7569816;
  v(6).new_lon := 60.768503;
  v(7).st := 'SNSD-DRI-Z210020446';
  v(7).addr := 'SNSD-ООО "Оазис" ИНН 0274192135 КПП 668545001-1931';
  v(7).old_lat := 55.7558;
  v(7).old_lon := 37.6173;
  v(7).new_lat := 56.7569816;
  v(7).new_lon := 60.768503;
  v(8).st := 'SNSD-TOB-01360518';
  v(8).addr := 'SNSD-ООО АШАН-208';
  v(8).old_lat := 55.7558;
  v(8).old_lon := 37.6173;
  v(8).new_lat := 55.3376159;
  v(8).new_lon := 37.7981392;
  v(9).st := 'SNSD-TOB-ЦО-07258418';
  v(9).addr := 'SNSD-ООО "Альбион-2002"-81';
  v(9).old_lat := 55.7558;
  v(9).old_lon := 37.6173;
  v(9).new_lat := 56.9965902;
  v(9).new_lon := 60.472916;
  v(10).st := 'SNSD-TOB-ЦО-07323693';
  v(10).addr := 'SNSD-ООО "Альбион-2002"-148';
  v(10).old_lat := 55.7558;
  v(10).old_lon := 37.6173;
  v(10).new_lat := 56.9965902;
  v(10).new_lon := 60.472916;
  v(11).st := 'SNSD-TOB-ЦО-07458920';
  v(11).addr := 'SNSD-ООО "Альбион-2002"-268';
  v(11).old_lat := 55.7558;
  v(11).old_lon := 37.6173;
  v(11).new_lat := 56.9965902;
  v(11).new_lon := 60.472916;
  v(12).st := 'SNSD-TOB-ЦО-07530782';
  v(12).addr := 'SNSD-ООО "Альбион-2002"-329';
  v(12).old_lat := 55.7558;
  v(12).old_lon := 37.6173;
  v(12).new_lat := 56.9965902;
  v(12).new_lon := 60.472916;
  v(13).st := 'SNSD-TOB-ЦО-07669851';
  v(13).addr := 'SNSD-ООО "Альбион-2002"-411';
  v(13).old_lat := 55.7558;
  v(13).old_lon := 37.6173;
  v(13).new_lat := 56.9965902;
  v(13).new_lon := 60.472916;
  v(14).st := 'SNSD-TOB-ЦО-07743394';
  v(14).addr := 'SNSD-ООО "Альбион-2002"-473';
  v(14).old_lat := 55.7558;
  v(14).old_lon := 37.6173;
  v(14).new_lat := 56.9965902;
  v(14).new_lon := 60.472916;
  v(15).st := 'SNSD-TOB-ЦО-07743435';
  v(15).addr := 'SNSD-ООО "Альбион-2002"-529';
  v(15).old_lat := 55.7558;
  v(15).old_lon := 37.6173;
  v(15).new_lat := 56.9965902;
  v(15).new_lon := 60.472916;
  v(16).st := 'SNSD-TOB-ЦО-07884540';
  v(16).addr := 'SNSD-ООО "Альбион-2002"-584';
  v(16).old_lat := 55.7558;
  v(16).old_lon := 37.6173;
  v(16).new_lat := 56.9965902;
  v(16).new_lon := 60.472916;
  v(17).st := 'SNSD-TOB-ЦО-07946176';
  v(17).addr := 'SNSD-ООО "Альбион-2002"-639';
  v(17).old_lat := 55.7558;
  v(17).old_lon := 37.6173;
  v(17).new_lat := 56.9965902;
  v(17).new_lon := 60.472916;
  v(18).st := 'SNSD-TOB-ЦО-08081919';
  v(18).addr := 'SNSD-ООО "Альбион-2002"-722';
  v(18).old_lat := 55.7558;
  v(18).old_lon := 37.6173;
  v(18).new_lat := 56.9965902;
  v(18).new_lon := 60.472916;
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
  IF SYS_CONTEXT('USERENV','CURRENT_SCHEMA') <> 'RABAEV' OR
     SYS_CONTEXT('USERENV','SESSION_USER') <> 'RABAEV' OR
     UPPER(SYS_CONTEXT('USERENV','DB_NAME')) <> 'ORCL' OR
     LOWER(SYS_CONTEXT('USERENV','SERVICE_NAME')) <> 'orcl' THEN
    RAISE_APPLICATION_ERROR(-20001,'Wrong Oracle target');
  END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-coordinates-batch4' AND STATUS='APPLIED';
  IF n=1 THEN
    SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('2026-11-11-sns-coordinates-batch1','2026-11-11-sns-coordinates-batch2','2026-11-11-sns-coordinates-batch3') AND STATUS='APPLIED';
    IF n<>3 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches must remain applied'); END IF;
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
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-coordinates-batch4'
    AND STATUS='ABSENT';
  IF 'ABSENT'='ABSENT' THEN
    SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-coordinates-batch4';
    IF n<>0 THEN RAISE_APPLICATION_ERROR(-20002,'Migration already recorded'); END IF;
  ELSIF n<>1 THEN RAISE_APPLICATION_ERROR(-20003,'Migration not applied'); END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('2026-11-11-sns-confirmed-coordinates-v1','2026-11-11-sns-confirmed-coordinates-v2') AND STATUS='APPLIED';
  IF n<>0 THEN RAISE_APPLICATION_ERROR(-20012,'Prior migration applied; reconcile snapshots'); END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('2026-11-11-sns-coordinates-batch1','2026-11-11-sns-coordinates-batch2','2026-11-11-sns-coordinates-batch3') AND STATUS='APPLIED';
  IF n<>3 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches must remain applied'); END IF;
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
  USING (SELECT '2026-11-11-sns-coordinates-batch4' id FROM dual) s ON (m.MIGRATION_ID=s.id)
  WHEN MATCHED THEN UPDATE SET m.STATUS='APPLIED', m.APPLIED_AT=SYSDATE, m.APPLIED_BY=USER
  WHEN NOT MATCHED THEN INSERT (MIGRATION_ID,DESCRIPTION,APPLIED_AT,APPLIED_BY,SCRIPT_NAME,ROLLBACK_SCRIPT,STATUS)
  VALUES (s.id,'SNS map matched coordinate snapshot',SYSDATE,USER,'001_apply.sql','002_rollback.sql','APPLIED');
  COMMIT;

  DBMS_OUTPUT.PUT_LINE('apply: 18 SNS coordinates checked');
EXCEPTION WHEN OTHERS THEN
  ROLLBACK;
  RAISE;
END;
/
