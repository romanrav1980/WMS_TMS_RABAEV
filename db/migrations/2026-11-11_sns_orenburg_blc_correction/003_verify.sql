-- MIGRATION_ID: 2026-11-11-sns-orenburg-blc-correction; mode: verify; source snapshot is snapshot.json.
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
DECLARE
  TYPE rec IS RECORD (st VARCHAR2(255), addr VARCHAR2(255), old_lat NUMBER, old_lon NUMBER, new_lat NUMBER, new_lon NUMBER, trip NUMBER);
  TYPE arr IS TABLE OF rec INDEX BY PLS_INTEGER;
  v arr;
  n NUMBER; lat NUMBER; lon NUMBER; trip NUMBER; dummy VARCHAR2(255);
BEGIN
  v(1).st := 'SNSD-DRI-7710586430';
  v(1).addr := 'SNSD-Пятерочка-742';
  v(1).old_lat := 51.8545537;
  v(1).old_lon := 55.1509325;
  v(1).new_lat := 51.8545537;
  v(1).new_lon := 55.1509325;
  v(2).st := 'SNSD-DRI-7713596033';
  v(2).addr := 'SNSD-Пятерочка-1120';
  v(2).old_lat := 51.8545537;
  v(2).old_lon := 55.1509325;
  v(2).new_lat := 51.8545537;
  v(2).new_lon := 55.1509325;
  v(3).st := 'SNSD-DRI-7715457999';
  v(3).addr := 'SNSD-Пятерочка-1418';
  v(3).old_lat := 51.8545537;
  v(3).old_lon := 55.1509325;
  v(3).new_lat := 51.8545537;
  v(3).new_lon := 55.1509325;
  v(4).st := 'SNSD-DRI-7717324776';
  v(4).addr := 'SNSD-Пятерочка-1711';
  v(4).old_lat := 51.8545537;
  v(4).old_lon := 55.1509325;
  v(4).new_lat := 51.8545537;
  v(4).new_lon := 55.1509325;
  v(5).st := 'SNSD-DRI-7719202237';
  v(5).addr := 'SNSD-Пятерочка-1939';
  v(5).old_lat := 51.8545537;
  v(5).old_lon := 55.1509325;
  v(5).new_lat := 51.8545537;
  v(5).new_lon := 55.1509325;
  v(1).trip := NULL;
  v(2).trip := NULL;
  v(3).trip := NULL;
  v(4).trip := NULL;
  v(5).trip := NULL;
  IF SYS_CONTEXT('USERENV','CURRENT_SCHEMA') <> 'RABAEV' OR
     SYS_CONTEXT('USERENV','SESSION_USER') <> 'RABAEV' OR
     UPPER(SYS_CONTEXT('USERENV','DB_NAME')) <> 'ORCL' OR
     LOWER(SYS_CONTEXT('USERENV','SERVICE_NAME')) <> 'orcl' THEN
    RAISE_APPLICATION_ERROR(-20001,'Wrong Oracle target');
  END IF;
  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-orenburg-blc-correction'
    AND STATUS='APPLIED';
  IF 'APPLIED'='ABSENT' THEN
    SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='2026-11-11-sns-orenburg-blc-correction';
    IF n<>0 THEN RAISE_APPLICATION_ERROR(-20002,'Migration already recorded'); END IF;
  ELSIF n<>1 THEN RAISE_APPLICATION_ERROR(-20003,'Migration not applied'); END IF;
  FOR i IN 1..v.COUNT LOOP
    IF v(i).st NOT LIKE 'SNSD-%' OR v(i).addr NOT LIKE 'SNSD-%' THEN
      RAISE_APPLICATION_ERROR(-20004,'Outside SNS fixture');
    END IF;
    SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS WHERE ST_NUMBER=v(i).st;
    IF n<>1 THEN RAISE_APPLICATION_ERROR(-20005,'ST not unique'); END IF;
    SELECT ADDR,TRANSTASK_ID INTO dummy,trip FROM RRL_SBORKA_PALLETS WHERE ST_NUMBER=v(i).st;
    IF dummy IS NULL OR dummy<>v(i).addr THEN RAISE_APPLICATION_ERROR(-20006,'ST address changed'); END IF;
    SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS WHERE ADDR=v(i).addr;
    IF n<>1 THEN RAISE_APPLICATION_ERROR(-20007,'Address shared with another ST'); END IF;
    SELECT COUNT(*) INTO n FROM RRL_ADDR WHERE ADDR=v(i).addr;
    IF n<>1 THEN RAISE_APPLICATION_ERROR(-20008,'Address not unique'); END IF;
    SELECT SHIROTA,DOLGOTA INTO lat,lon FROM RRL_ADDR WHERE ADDR=v(i).addr;
    IF (lat IS NULL AND v(i).new_lat IS NOT NULL) OR
       (lat IS NOT NULL AND v(i).new_lat IS NULL) OR
       (lat IS NOT NULL AND v(i).new_lat IS NOT NULL AND lat<>v(i).new_lat) OR
       (lon IS NULL AND v(i).new_lon IS NOT NULL) OR
       (lon IS NOT NULL AND v(i).new_lon IS NULL) OR
       (lon IS NOT NULL AND v(i).new_lon IS NOT NULL AND lon<>v(i).new_lon) THEN
      RAISE_APPLICATION_ERROR(-20009,'Coordinates changed since snapshot');
    END IF;

  END LOOP;

  DBMS_OUTPUT.PUT_LINE('verify: 5 SNS coordinates checked');
EXCEPTION WHEN OTHERS THEN
  ROLLBACK;
  RAISE;
END;
/
