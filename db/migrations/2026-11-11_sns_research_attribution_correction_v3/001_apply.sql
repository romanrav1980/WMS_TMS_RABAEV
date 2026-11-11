-- MIGRATION_ID: 2026-11-11-sns-research-attribution-correction-v3; mode: apply; source snapshot is snapshot.json.
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
DECLARE
  TYPE rec IS RECORD (st VARCHAR2(255), addr VARCHAR2(255), old_lat NUMBER, old_lon NUMBER, new_lat NUMBER, new_lon NUMBER, trip NUMBER);
  TYPE arr IS TABLE OF rec INDEX BY PLS_INTEGER;
  v arr;
  n NUMBER; lat NUMBER; lon NUMBER; trip NUMBER; dummy VARCHAR2(255);
BEGIN
  v(1).st := 'SNSD-DRI-6207640952';
  v(1).addr := 'SNSD-ООО "Бэст Прайс", РЦ Краснодар-814';
  v(1).old_lat := 45.201693;
  v(1).old_lon := 39.126521;
  v(1).new_lat := 45.201693;
  v(1).new_lon := 39.126521;
  v(2).st := 'SNSD-DRI-6207665260';
  v(2).addr := 'SNSD-ООО "Бэст Прайс", РЦ Краснодар-1098';
  v(2).old_lat := 45.201693;
  v(2).old_lon := 39.126521;
  v(2).new_lat := 45.201693;
  v(2).new_lon := 39.126521;
  v(3).st := 'SNSD-DRI-6207690297';
  v(3).addr := 'SNSD-ООО "Бэст Прайс", РЦ Краснодар-1394';
  v(3).old_lat := 45.201693;
  v(3).old_lon := 39.126521;
  v(3).new_lat := 45.201693;
  v(3).new_lon := 39.126521;
  v(4).st := 'SNSD-DRI-6207716714';
  v(4).addr := 'SNSD-ООО "Бэст Прайс", РЦ Краснодар-1672';
  v(4).old_lat := 45.201693;
  v(4).old_lon := 39.126521;
  v(4).new_lat := 45.201693;
  v(4).new_lon := 39.126521;
  v(5).st := 'SNSD-DRI-6207716715';
  v(5).addr := 'SNSD-ООО "Бэст Прайс", РЦ Краснодар-1673';
  v(5).old_lat := 45.201693;
  v(5).old_lon := 39.126521;
  v(5).new_lat := 45.201693;
  v(5).new_lon := 39.126521;
  v(6).st := 'SNSD-DRI-6207743666';
  v(6).addr := 'SNSD-ООО "Бэст Прайс", РЦ Краснодар-1914';
  v(6).old_lat := 45.201693;
  v(6).old_lon := 39.126521;
  v(6).new_lat := 45.201693;
  v(6).new_lon := 39.126521;
  v(7).st := 'SNSD-DRI-6207748120';
  v(7).addr := 'SNSD-ООО "Бэст Прайс", РЦ Краснодар-1956';
  v(7).old_lat := 45.201693;
  v(7).old_lon := 39.126521;
  v(7).new_lat := 45.201693;
  v(7).new_lon := 39.126521;
  v(8).st := 'SNSD-DRI-7710586430';
  v(8).addr := 'SNSD-Пятерочка-742';
  v(8).old_lat := 51.8545537;
  v(8).old_lon := 55.1509325;
  v(8).new_lat := 51.8545537;
  v(8).new_lon := 55.1509325;
  v(9).st := 'SNSD-DRI-7713302195';
  v(9).addr := 'SNSD-РЦ Омск-1074';
  v(9).old_lat := 55.000988;
  v(9).old_lon := 73.164923;
  v(9).new_lat := 55.000988;
  v(9).new_lon := 73.164923;
  v(10).st := 'SNSD-DRI-7713596033';
  v(10).addr := 'SNSD-Пятерочка-1120';
  v(10).old_lat := 51.8545537;
  v(10).old_lon := 55.1509325;
  v(10).new_lat := 51.8545537;
  v(10).new_lon := 55.1509325;
  v(11).st := 'SNSD-DRI-7715172093';
  v(11).addr := 'SNSD-РЦ Омск-1367';
  v(11).old_lat := 55.000988;
  v(11).old_lon := 73.164923;
  v(11).new_lat := 55.000988;
  v(11).new_lon := 73.164923;
  v(12).st := 'SNSD-DRI-7715457999';
  v(12).addr := 'SNSD-Пятерочка-1418';
  v(12).old_lat := 51.8545537;
  v(12).old_lon := 55.1509325;
  v(12).new_lat := 51.8545537;
  v(12).new_lon := 55.1509325;
  v(13).st := 'SNSD-DRI-7716945040';
  v(13).addr := 'SNSD-РЦ Омск-1621';
  v(13).old_lat := 55.000988;
  v(13).old_lon := 73.164923;
  v(13).new_lat := 55.000988;
  v(13).new_lon := 73.164923;
  v(14).st := 'SNSD-DRI-7717324776';
  v(14).addr := 'SNSD-Пятерочка-1711';
  v(14).old_lat := 51.8545537;
  v(14).old_lon := 55.1509325;
  v(14).new_lat := 51.8545537;
  v(14).new_lon := 55.1509325;
  v(15).st := 'SNSD-DRI-7718918975';
  v(15).addr := 'SNSD-РЦ Омск-1895';
  v(15).old_lat := 55.000988;
  v(15).old_lon := 73.164923;
  v(15).new_lat := 55.000988;
  v(15).new_lon := 73.164923;
  v(16).st := 'SNSD-DRI-7719202237';
  v(16).addr := 'SNSD-Пятерочка-1939';
  v(16).old_lat := 51.8545537;
  v(16).old_lon := 55.1509325;
  v(16).new_lat := 51.8545537;
  v(16).new_lon := 55.1509325;
  v(17).st := 'SNSD-TOB-23000Y9004861';
  v(17).addr := 'SNSD-860000 РЦ Сургут-195';
  v(17).old_lat := 61.285753;
  v(17).old_lon := 73.200716;
  v(17).new_lat := 61.285753;
  v(17).new_lon := 73.200716;
  v(18).st := 'SNSD-TOB-23000Y9051044';
  v(18).addr := 'SNSD-РЦ Адыгея-656';
  v(18).old_lat := 44.872323;
  v(18).old_lon := 39.180804;
  v(18).new_lat := 44.872323;
  v(18).new_lon := 39.180804;
  v(19).st := 'SNSD-TOB-23000Y9055599';
  v(19).addr := 'SNSD-РЦ Адыгея-679';
  v(19).old_lat := 44.872323;
  v(19).old_lon := 39.180804;
  v(19).new_lat := 44.872323;
  v(19).new_lon := 39.180804;
  v(20).st := 'SNSD-TOB-YB22020744';
  v(20).addr := 'SNSD-860000 РЦ Сургут-22';
  v(20).old_lat := 61.285753;
  v(20).old_lon := 73.200716;
  v(20).new_lat := 61.285753;
  v(20).new_lon := 73.200716;
  v(21).st := 'SNSD-TOB-YB22140772';
  v(21).addr := 'SNSD-860000 РЦ Сургут-354';
  v(21).old_lat := 61.285753;
  v(21).old_lon := 73.200716;
  v(21).new_lat := 61.285753;
  v(21).new_lon := 73.200716;
  v(22).st := 'SNSD-TOB-YB22202962';
  v(22).addr := 'SNSD-860000 РЦ Сургут-523';
  v(22).old_lat := 61.285753;
  v(22).old_lon := 73.200716;
  v(22).new_lat := 61.285753;
  v(22).new_lon := 73.200716;
  v(23).st := 'SNSD-TOB-YB22203672';
  v(23).addr := 'SNSD-РЦ Адыгея-527';
  v(23).old_lat := 44.872323;
  v(23).old_lon := 39.180804;
  v(23).new_lat := 44.872323;
  v(23).new_lon := 39.180804;
  v(24).st := 'SNSD-TOB-YB22260056';
  v(24).addr := 'SNSD-860000 РЦ Сургут-664';
  v(24).old_lat := 61.285753;
  v(24).old_lon := 73.200716;
  v(24).new_lat := 61.285753;
  v(24).new_lon := 73.200716;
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
  IF SYS_CONTEXT('USERENV','CURRENT_SCHEMA') <> 'RABAEV' OR
     SYS_CONTEXT('USERENV','SESSION_USER') <> 'RABAEV' OR
     UPPER(SYS_CONTEXT('USERENV','DB_NAME')) <> 'ORCL' OR
     LOWER(SYS_CONTEXT('USERENV','SERVICE_NAME')) <> 'orcl' THEN
    RAISE_APPLICATION_ERROR(-20001,'Wrong Oracle target');
  END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-research-attribution-correction-v3'
    AND STATUS='ABSENT';
  IF 'ABSENT'='ABSENT' THEN
    SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-research-attribution-correction-v3';
    IF n<>0 THEN RAISE_APPLICATION_ERROR(-20002,'Migration already recorded'); END IF;
  ELSIF n<>1 THEN RAISE_APPLICATION_ERROR(-20003,'Migration not applied'); END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('2026-11-11-sns-coordinates-batch81','2026-11-11-sns-coordinates-batch82','2026-11-11-sns-coordinates-batch38','2026-11-11-sns-orenburg-blc-correction','2026-11-11-sns-coordinates-batch43') AND STATUS='APPLIED';
  IF n<>5 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches must remain applied'); END IF;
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
    SELECT COUNT(*) INTO n FROM RRL_ADDR WHERE ADDR=v(i).addr AND SHIROTA=v(i).new_lat AND DOLGOTA=v(i).new_lon;
    IF n <> 1 THEN RAISE_APPLICATION_ERROR(-20010,'Address verification count'); END IF;
  END LOOP;
  MERGE INTO RRL_SCHEMA_MIGRATIONS m
  USING (SELECT '2026-11-11-sns-research-attribution-correction-v3' id FROM dual) s ON (m.MIGRATION_ID=s.id)
  WHEN MATCHED THEN UPDATE SET m.STATUS='APPLIED', m.APPLIED_AT=SYSDATE, m.APPLIED_BY=USER
  WHEN NOT MATCHED THEN INSERT (MIGRATION_ID,DESCRIPTION,APPLIED_AT,APPLIED_BY,SCRIPT_NAME,ROLLBACK_SCRIPT,STATUS)
  VALUES (s.id,'SNS map matched coordinate snapshot',SYSDATE,USER,'001_apply.sql','002_rollback.sql','APPLIED');
  COMMIT;

  DBMS_OUTPUT.PUT_LINE('apply: 24 SNS coordinates checked');
EXCEPTION WHEN OTHERS THEN
  ROLLBACK;
  RAISE;
END;
/
