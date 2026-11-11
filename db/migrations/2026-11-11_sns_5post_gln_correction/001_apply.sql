-- MIGRATION_ID: 2026-11-11-sns-5post-gln-correction; mode: apply; source snapshot is snapshot.json.
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
DECLARE
  TYPE rec IS RECORD (st VARCHAR2(255), addr VARCHAR2(255), old_lat NUMBER, old_lon NUMBER, new_lat NUMBER, new_lon NUMBER, trip NUMBER);
  TYPE arr IS TABLE OF rec INDEX BY PLS_INTEGER;
  v arr;
  n NUMBER; lat NUMBER; lon NUMBER; trip NUMBER; dummy VARCHAR2(255);
BEGIN
  v(1).st := 'SNSD-DRI-7710586428';
  v(1).addr := 'SNSD-Пятерочка Волга-740';
  v(1).old_lat := 55.7558;
  v(1).old_lon := 37.6173;
  v(1).new_lat := 55.847156;
  v(1).new_lon := 48.838426;
  v(2).st := 'SNSD-DRI-7711415498';
  v(2).addr := 'SNSD-ООО «Агроторг»-792';
  v(2).old_lat := 57.15338;
  v(2).old_lon := 65.685415;
  v(2).new_lat := 57.153380;
  v(2).new_lon := 65.685415;
  v(3).st := 'SNSD-DRI-7713299491';
  v(3).addr := 'SNSD-Пятерочка Волга-1071';
  v(3).old_lat := 55.7558;
  v(3).old_lon := 37.6173;
  v(3).new_lat := 55.847156;
  v(3).new_lon := 48.838426;
  v(4).st := 'SNSD-DRI-7713306078';
  v(4).addr := 'SNSD-ООО «Агроторг»-1075';
  v(4).old_lat := 57.15338;
  v(4).old_lon := 65.685415;
  v(4).new_lat := 57.153380;
  v(4).new_lon := 65.685415;
  v(5).st := 'SNSD-DRI-7715172754';
  v(5).addr := 'SNSD-ООО «Агроторг»-1368';
  v(5).old_lat := 57.15338;
  v(5).old_lon := 65.685415;
  v(5).new_lat := 57.153380;
  v(5).new_lon := 65.685415;
  v(6).st := 'SNSD-DRI-7715172959';
  v(6).addr := 'SNSD-Пятерочка Волга-1369';
  v(6).old_lat := 55.7558;
  v(6).old_lon := 37.6173;
  v(6).new_lat := 55.847156;
  v(6).new_lon := 48.838426;
  v(7).st := 'SNSD-DRI-7716973813';
  v(7).addr := 'SNSD-ООО «Агроторг»-1622';
  v(7).old_lat := 57.15338;
  v(7).old_lon := 65.685415;
  v(7).new_lat := 57.153380;
  v(7).new_lon := 65.685415;
  v(8).st := 'SNSD-DRI-7717031096';
  v(8).addr := 'SNSD-Пятерочка Волга-1625';
  v(8).old_lat := 55.7558;
  v(8).old_lon := 37.6173;
  v(8).new_lat := 55.847156;
  v(8).new_lon := 48.838426;
  v(9).st := 'SNSD-DRI-7718919342';
  v(9).addr := 'SNSD-ООО «Агроторг»-1896';
  v(9).old_lat := 57.15338;
  v(9).old_lon := 65.685415;
  v(9).new_lat := 57.153380;
  v(9).new_lon := 65.685415;
  v(10).st := 'SNSD-TOB-7711417907';
  v(10).addr := 'SNSD-ООО «Агроторг»-16';
  v(10).old_lat := 57.1560763;
  v(10).old_lon := 65.6770897;
  v(10).new_lat := 57.153380;
  v(10).new_lon := 65.685415;
  v(11).st := 'SNSD-TOB-7711428067';
  v(11).addr := 'SNSD-Пятерочка Волга-17';
  v(11).old_lat := 55.8565954;
  v(11).old_lon := 48.8370515;
  v(11).new_lat := 55.847156;
  v(11).new_lon := 48.838426;
  v(12).st := 'SNSD-TOB-7713299497';
  v(12).addr := 'SNSD-Пятерочка Волга-197';
  v(12).old_lat := 55.8565954;
  v(12).old_lon := 48.8370515;
  v(12).new_lat := 55.847156;
  v(12).new_lon := 48.838426;
  v(13).st := 'SNSD-TOB-7713306082';
  v(13).addr := 'SNSD-ООО «Агроторг»-201';
  v(13).old_lat := 57.1560763;
  v(13).old_lon := 65.6770897;
  v(13).new_lat := 57.153380;
  v(13).new_lon := 65.685415;
  v(14).st := 'SNSD-TOB-7715172755';
  v(14).addr := 'SNSD-ООО «Агроторг»-347';
  v(14).old_lat := 57.1560763;
  v(14).old_lon := 65.6770897;
  v(14).new_lat := 57.153380;
  v(14).new_lon := 65.685415;
  v(15).st := 'SNSD-TOB-7715172960';
  v(15).addr := 'SNSD-Пятерочка Волга-348';
  v(15).old_lat := 55.8565954;
  v(15).old_lon := 48.8370515;
  v(15).new_lat := 55.847156;
  v(15).new_lon := 48.838426;
  v(16).st := 'SNSD-TOB-7716973831';
  v(16).addr := 'SNSD-ООО «Агроторг»-516';
  v(16).old_lat := 57.1560763;
  v(16).old_lon := 65.6770897;
  v(16).new_lat := 57.153380;
  v(16).new_lon := 65.685415;
  v(17).st := 'SNSD-TOB-7717031097';
  v(17).addr := 'SNSD-Пятерочка Волга-519';
  v(17).old_lat := 55.8565954;
  v(17).old_lon := 48.8370515;
  v(17).new_lat := 55.847156;
  v(17).new_lon := 48.838426;
  v(18).st := 'SNSD-TOB-7718919343';
  v(18).addr := 'SNSD-ООО «Агроторг»-659';
  v(18).old_lat := 57.1560763;
  v(18).old_lon := 65.6770897;
  v(18).new_lat := 57.153380;
  v(18).new_lon := 65.685415;
  v(19).st := 'SNSD-TOB-7718922442';
  v(19).addr := 'SNSD-Пятерочка Волга-661';
  v(19).old_lat := 55.8565954;
  v(19).old_lon := 48.8370515;
  v(19).new_lat := 55.847156;
  v(19).new_lon := 48.838426;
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
  IF SYS_CONTEXT('USERENV','CURRENT_SCHEMA') <> 'RABAEV' OR
     SYS_CONTEXT('USERENV','SESSION_USER') <> 'RABAEV' OR
     UPPER(SYS_CONTEXT('USERENV','DB_NAME')) <> 'ORCL' OR
     LOWER(SYS_CONTEXT('USERENV','SERVICE_NAME')) <> 'orcl' THEN
    RAISE_APPLICATION_ERROR(-20001,'Wrong Oracle target');
  END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-5post-gln-correction' AND STATUS='APPLIED';
  IF n=1 THEN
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
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-5post-gln-correction'
    AND STATUS='ABSENT';
  IF 'ABSENT'='ABSENT' THEN
    SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-5post-gln-correction';
    IF n<>0 THEN RAISE_APPLICATION_ERROR(-20002,'Migration already recorded'); END IF;
  ELSIF n<>1 THEN RAISE_APPLICATION_ERROR(-20003,'Migration not applied'); END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('2026-11-11-sns-coordinates-batch1','2026-11-11-sns-coordinates-batch2','2026-11-11-sns-coordinates-batch3','2026-11-11-sns-coordinates-batch4','2026-11-11-sns-coordinates-batch5','2026-11-11-sns-coordinates-batch6') AND STATUS='APPLIED';
  IF n<>6 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches must remain applied'); END IF;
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
  USING (SELECT '2026-11-11-sns-5post-gln-correction' id FROM dual) s ON (m.MIGRATION_ID=s.id)
  WHEN MATCHED THEN UPDATE SET m.STATUS='APPLIED', m.APPLIED_AT=SYSDATE, m.APPLIED_BY=USER
  WHEN NOT MATCHED THEN INSERT (MIGRATION_ID,DESCRIPTION,APPLIED_AT,APPLIED_BY,SCRIPT_NAME,ROLLBACK_SCRIPT,STATUS)
  VALUES (s.id,'SNS map matched coordinate snapshot',SYSDATE,USER,'001_apply.sql','002_rollback.sql','APPLIED');
  COMMIT;

  DBMS_OUTPUT.PUT_LINE('apply: 19 SNS coordinates checked');
EXCEPTION WHEN OTHERS THEN
  ROLLBACK;
  RAISE;
END;
/
