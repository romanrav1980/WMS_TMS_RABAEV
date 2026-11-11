"""Snapshot unprocessed SNS rows for a provenance-only, guarded note migration."""
import hashlib
import json
import os
from pathlib import Path

import oracledb
from stock_posting_environment import load_local_oracle_environment

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'db/migrations/2026-11-11_sns_missing_box_provenance'
INPUT = ROOT / 'api/wms_api_server/app/modules/transport/infrastructure/sns_missing_boxes.json'
MID = '2026-11-11-sns-missing-box-provenance'
SUFFIX = '; короба: в источнике отсутствуют, 1 — техническая заглушка'


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def main():
    if OUT.exists():
        raise RuntimeError('Snapshot already exists; do not overwrite')
    data = INPUT.read_bytes()
    ids = json.loads(data)['orders']
    if len(ids) != 69 or len(set(ids)) != 69:
        raise RuntimeError('Expected 69 unique source orders')
    load_local_oracle_environment()
    defaults = json.loads((ROOT / 'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', defaults['local']['oracleDsn'])
    if dsn.lower() != '127.0.0.1:1521/orcl' or os.environ.get('WMS_ORACLE_USER', 'RABAEV').upper() != 'RABAEV':
        raise RuntimeError('Unexpected Oracle target')
    rows = []
    with oracledb.connect(user=os.environ.get('WMS_ORACLE_USER', 'RABAEV'), password=os.environ['WMS_ORACLE_PASSWORD'], dsn=dsn) as conn:
        cur = conn.cursor(); cur.execute('set transaction read only')
        for st in ids:
            cur.execute("""select p.id,p.st_number,p.pallet_uid,p.prim,p.stdate,p.transtask_id,p.condition,
                   nvl(p.prooved,0),nvl(p.prooved_by_scan,0),p.scan_qc_operation_id,p.weight_qc_operation_id,p.summary_task_id,
                   r.quantity,r.order_weight,r.taresize,r.pack_count
              from rrl_sborka_pallets p join rrl_sborka_pallet_rows r on r.pallet_uid=p.pallet_uid where p.st_number=:st""", st=st)
            found = cur.fetchall()
            if len(found) != 1:
                raise RuntimeError('Order/row not unique: ' + st)
            row = found[0]
            if row[5] is not None or row[6] != 0 or any(row[7:12]) or row[12] != 1 or not row[3] or SUFFIX in row[3]:
                raise RuntimeError('Changed, assigned or processed order: ' + st)
            cur.execute("""select (select count(*) from rrl_tt_hu_load_st where sborka_pallet_id=:pid) +
                (select count(*) from rrl_pick_task where pallet_uid=:puid) +
                (select count(*) from rrl_pick_reservation where pallet_uid=:puid) +
                (select count(*) from rrl_transport_task_history where st_number=:st) +
                (select count(*) from rrl_st_defer_decision where st_number=:st) from dual""", pid=row[0], puid=row[2], st=st)
            if cur.fetchone()[0]:
                raise RuntimeError('Processing history found: ' + st)
            rows.append({'id': row[0], 'st': st, 'pallet_uid': row[2], 'before': row[3], 'after': row[3] + SUFFIX,
                         'date': row[4].strftime('%Y-%m-%d %H:%M:%S'), 'quantity': str(row[12]), 'weight': str(row[13]),
                         'volume': str(row[14]), 'pack_count': str(row[15])})
        conn.rollback()
    if INPUT.read_bytes() != data:
        raise RuntimeError('Source manifest changed')
    OUT.mkdir(parents=True)
    (OUT / 'snapshot.json').write_text(json.dumps({'migration_id': MID, 'manifest_sha256': hashlib.sha256(data).hexdigest(), 'rows': rows}, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    assignments = '\n'.join(f"  v({i}).id:={r['id']}; v({i}).st:={literal(r['st'])}; v({i}).puid:={literal(r['pallet_uid'])}; v({i}).old_note:={literal(r['before'])}; v({i}).new_note:={literal(r['after'])}; v({i}).dt:=to_date({literal(r['date'])},'YYYY-MM-DD HH24:MI:SS'); v({i}).weight:={r['weight']}; v({i}).volume:={r['volume']}; v({i}).packs:={r['pack_count']};" for i, r in enumerate(rows, 1))
    prefix = """DECLARE
  TYPE item IS RECORD(id NUMBER,st VARCHAR2(100),puid VARCHAR2(200),old_note VARCHAR2(1024),new_note VARCHAR2(1024),dt DATE,weight NUMBER,volume NUMBER,packs NUMBER);
  TYPE items IS TABLE OF item INDEX BY PLS_INTEGER; v items; n NUMBER; locked_id NUMBER;
BEGIN
""" + assignments + '\n'
    guard = """  FOR i IN 1..v.COUNT LOOP
    SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS WHERE ID=v(i).id AND ST_NUMBER=v(i).st AND PALLET_UID=v(i).puid;
    IF n<>1 THEN RAISE_APPLICATION_ERROR(-20001,'SNS order identity changed'); END IF;
    SELECT ID INTO locked_id FROM RRL_SBORKA_PALLETS WHERE ID=v(i).id FOR UPDATE NOWAIT;
    SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS p JOIN RRL_SBORKA_PALLET_ROWS r ON r.PALLET_UID=p.PALLET_UID
      WHERE p.ID=v(i).id AND p.STDATE=v(i).dt AND p.TRANSTASK_ID IS NULL AND p.CONDITION=0
        AND NVL(p.PROOVED,0)=0 AND NVL(p.PROOVED_BY_SCAN,0)=0 AND p.SCAN_QC_OPERATION_ID IS NULL
        AND p.WEIGHT_QC_OPERATION_ID IS NULL AND p.SUMMARY_TASK_ID IS NULL AND p.PRIM=NOTE_VALUE
        AND r.QUANTITY=1 AND r.ORDER_WEIGHT=v(i).weight AND r.TARESIZE=v(i).volume AND r.PACK_COUNT=v(i).packs;
    IF n<>1 THEN RAISE_APPLICATION_ERROR(-20002,'SNS order changed or processed'); END IF;
    SELECT (SELECT COUNT(*) FROM RRL_TT_HU_LOAD_ST WHERE SBORKA_PALLET_ID=v(i).id)
         +(SELECT COUNT(*) FROM RRL_PICK_TASK WHERE PALLET_UID=v(i).puid)
         +(SELECT COUNT(*) FROM RRL_PICK_RESERVATION WHERE PALLET_UID=v(i).puid)
         +(SELECT COUNT(*) FROM RRL_TRANSPORT_TASK_HISTORY WHERE ST_NUMBER=v(i).st)
         +(SELECT COUNT(*) FROM RRL_ST_DEFER_DECISION WHERE ST_NUMBER=v(i).st) INTO n FROM dual;
    IF n<>0 THEN RAISE_APPLICATION_ERROR(-20003,'SNS order has processing history'); END IF;
  END LOOP;
"""
    for name, mode in [('000_preflight.sql', 'preflight'), ('001_apply.sql', 'apply'), ('002_rollback.sql', 'rollback'), ('003_verify.sql', 'verify')]:
        expected = 'v(i).new_note' if mode in ('rollback', 'verify') else 'v(i).old_note'
        status = "STATUS='APPLIED'" if mode in ('rollback', 'verify') else "1=1"
        count = 1 if mode in ('rollback', 'verify') else 0
        text = prefix + f"  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID={literal(MID)} AND {status}; IF n<>{count} THEN RAISE_APPLICATION_ERROR(-20005,'ledger state'); END IF;\n" + guard.replace('NOTE_VALUE', expected)
        if mode == 'apply':
            text += "  FOR i IN 1..v.COUNT LOOP UPDATE RRL_SBORKA_PALLETS SET PRIM=v(i).new_note WHERE ID=v(i).id; IF SQL%ROWCOUNT<>1 THEN RAISE_APPLICATION_ERROR(-20004,'note update count'); END IF; END LOOP;\n"
            text += f"  INSERT INTO RRL_SCHEMA_MIGRATIONS(MIGRATION_ID,DESCRIPTION,SCRIPT_NAME,ROLLBACK_SCRIPT,STATUS) VALUES ({literal(MID)},'SNS missing box source provenance','001_apply.sql','002_rollback.sql','APPLIED');\n"
        elif mode == 'rollback':
            text += "  FOR i IN 1..v.COUNT LOOP UPDATE RRL_SBORKA_PALLETS SET PRIM=v(i).old_note WHERE ID=v(i).id; IF SQL%ROWCOUNT<>1 THEN RAISE_APPLICATION_ERROR(-20004,'note rollback count'); END IF; END LOOP;\n"
            text += f"  UPDATE RRL_SCHEMA_MIGRATIONS SET STATUS='ROLLED_BACK' WHERE MIGRATION_ID={literal(MID)} AND STATUS='APPLIED'; IF SQL%ROWCOUNT<>1 THEN RAISE_APPLICATION_ERROR(-20005,'ledger state'); END IF;\n"
        text += 'END;\n/\n'
        (OUT / name).write_text(text, encoding='utf8')
    files = ['snapshot.json', '000_preflight.sql', '001_apply.sql', '002_rollback.sql', '003_verify.sql']
    (OUT / 'manifest.json').write_text(json.dumps({'files': {name: hashlib.sha256((OUT / name).read_bytes()).hexdigest() for name in files}}, indent=2)+'\n', encoding='utf8')
    (OUT / 'README.md').write_text('Provenance-only correction for 69 SNS tobacco orders. No box, weight, volume, date, address or assignment changes. Snapshot captures before/after notes and values. Insufficient METRO comparisons: no numeric estimation is applied. Preflight/apply/verify/rollback require exact unchanged, unassigned and unprocessed state; use the checker in one transaction and never reseed.\n', encoding='utf8')
    print('Prepared 69 provenance-only notes; no quantities changed')


if __name__ == '__main__':
    main()
