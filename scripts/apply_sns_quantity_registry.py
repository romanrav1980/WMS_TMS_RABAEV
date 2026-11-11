"""Guarded local SNS provenance migration; no order or trip data are updated."""
import argparse
import hashlib
import json
import os
from decimal import Decimal
from pathlib import Path

import oracledb
from stock_posting_environment import load_local_oracle_environment

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'db/migrations/2026-11-11_sns_quantity_registry'
MIGRATION = '2026-11-11-sns-quantity-registry'
SNAP_HASH = 'e28bdf086af3238705b2ab3d6a7481ac9c8fdb64eaf57ba00b6b5a7be3c2c365'


def snapshot():
    raw = (FOLDER / 'snapshot_exact.json').read_bytes()
    if hashlib.sha256(raw.replace(b'\r\n', b'\n')).hexdigest() != SNAP_HASH:
        raise RuntimeError('Snapshot hash mismatch')
    doc = json.loads(raw)
    if len(doc['records']) != 2016 or doc['counts'] != {'weight_estimated': 1578, 'volume_estimated': 1578, 'boxes_estimated': 69}:
        raise RuntimeError('Snapshot counts mismatch')
    return doc['records']


def source_rows(cur):
    cur.execute("""select p.id,p.st_number,p.pallet_uid,p.prim,r.quantity,r.order_weight,r.taresize,r.pack_count,r.ei
      from rrl_sborka_pallets p left join rrl_sborka_pallet_rows r on r.pallet_uid=p.pallet_uid
      where p.st_number like 'SNSD-%' order by p.id""")
    return cur.fetchall()


def expected_source(records):
    def num(value): return None if value is None else Decimal(str(value))
    return [(Decimal(r['id']),r['st_number'],r['pallet_uid'],r['prim'],num(r['quantity']),num(r['order_weight']),
             num(r['taresize']),num(r['pack_count']),r['ei']) for r in records]


def assert_source(cur, records):
    if source_rows(cur) != expected_source(records):
        raise RuntimeError('Current source differs from saved snapshot; no data written')


def registry_rows(records):
    def num(value): return None if value is None else Decimal(str(value))
    return [(r['id'],r['st_number'],r['pallet_uid'],r['boxes_origin'],r['weight_origin'],r['volume_origin'],
             num(r['quantity']),num(r['order_weight']),num(r['taresize']),num(r['pack_count']),r['ei'],
             hashlib.sha256((r['prim'] or '').encode('utf8')).hexdigest(),MIGRATION) for r in records]


def assert_registry(cur, records):
    cur.execute('select ST_ID,ST_NUMBER,PALLET_UID,BOXES_ORIGIN,WEIGHT_ORIGIN,VOLUME_ORIGIN,SNAP_QUANTITY,SNAP_WEIGHT,SNAP_TARESIZE,SNAP_PACK_COUNT,SNAP_EI,SOURCE_NOTE_SHA256,SOURCE_MIGRATION from RRL_SNS_QUANTITY_ORIGIN order by ST_ID')
    if cur.fetchall() != registry_rows(records):
        raise RuntimeError('Registry differs from frozen snapshot')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['preflight','apply','verify','rollback'])
    action = parser.parse_args().action
    records = snapshot()
    load_local_oracle_environment()
    oracledb.defaults.fetch_decimals = True
    defaults = json.loads((ROOT / 'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', defaults['local']['oracleDsn'])
    user = os.environ.get('WMS_ORACLE_USER','RABAEV')
    if dsn.lower() != '127.0.0.1:1521/orcl' or user.upper() != 'RABAEV':
        raise RuntimeError('Unexpected Oracle target')
    with oracledb.connect(user=user,password=os.environ['WMS_ORACLE_PASSWORD'],dsn=dsn) as conn:
        cur = conn.cursor()
        cur.execute("select count(*) from user_tables where table_name='RRL_SNS_QUANTITY_ORIGIN'")
        exists = bool(cur.fetchone()[0])
        if action == 'preflight':
            if exists: raise RuntimeError('Registry already exists')
            assert_source(cur,records)
            print('Preflight passed: 2016 source records match exactly')
        elif action == 'apply':
            cur.execute('select status from RRL_SCHEMA_MIGRATIONS where MIGRATION_ID=:id',id=MIGRATION)
            status = cur.fetchone()
            if status and status[0] != 'ROLLED_BACK': raise RuntimeError('Unexpected migration ledger state')
            if exists:
                cur.execute("select column_name from user_tab_columns where table_name='RRL_SNS_QUANTITY_ORIGIN' order by column_id")
                expected = 'ST_ID ST_NUMBER PALLET_UID BOXES_ORIGIN WEIGHT_ORIGIN VOLUME_ORIGIN SNAP_QUANTITY SNAP_WEIGHT SNAP_TARESIZE SNAP_PACK_COUNT SNAP_EI SOURCE_NOTE_SHA256 SOURCE_MIGRATION'.split()
                if [r[0] for r in cur.fetchall()] != expected: raise RuntimeError('Unexpected existing registry structure')
                cur.execute("select constraint_type,status from user_constraints where table_name='RRL_SNS_QUANTITY_ORIGIN' and constraint_type in ('P','U')")
                if sorted(cur.fetchall()) != [('P','ENABLED'),('U','ENABLED'),('U','ENABLED')]: raise RuntimeError('Unexpected registry constraints')
                cur.execute('select count(*) from RRL_SNS_QUANTITY_ORIGIN')
                if cur.fetchone()[0] != 0: raise RuntimeError('Existing registry is not empty')
                cur.execute("select count(*) from user_dependencies where referenced_name='RRL_SNS_QUANTITY_ORIGIN'")
                if cur.fetchone()[0] != 0: raise RuntimeError('Existing registry has dependencies')
            assert_source(cur,records)
            if not exists:
                cur.execute((FOLDER / '001_schema.sql').read_text(encoding='utf8').strip().rstrip(';'))
            try:
                cur.execute('lock table RRL_SBORKA_PALLETS in share mode wait 10')
                cur.execute('lock table RRL_SBORKA_PALLET_ROWS in share mode wait 10')
                assert_source(cur,records)
                cur.executemany('insert into RRL_SNS_QUANTITY_ORIGIN values (:1,:2,:3,:4,:5,:6,:7,:8,:9,:10,:11,:12,:13)',registry_rows(records))
                if status:
                    cur.execute("update RRL_SCHEMA_MIGRATIONS set STATUS='APPLIED',APPLIED_AT=sysdate where MIGRATION_ID=:id and STATUS='ROLLED_BACK'",id=MIGRATION)
                    if cur.rowcount != 1: raise RuntimeError('Migration ledger changed')
                else:
                    cur.execute("insert into RRL_SCHEMA_MIGRATIONS (MIGRATION_ID,DESCRIPTION,APPLIED_AT,APPLIED_BY,SCRIPT_NAME,ROLLBACK_SCRIPT,STATUS) values (:id,'SNS quantity origin registry',sysdate,user,'001_schema.sql','002_rollback.sql','APPLIED')",id=MIGRATION)
                assert_registry(cur,records)
                conn.commit()
            except Exception:
                conn.rollback()
                print('Apply failed; empty table may remain because Oracle DDL commits. Inspect before retry.')
                raise
            print('Applied 2016 registry records; source quantities unchanged')
        elif action == 'verify':
            if not exists: raise RuntimeError('Registry missing')
            assert_registry(cur,records)
            cur.execute('select status from RRL_SCHEMA_MIGRATIONS where MIGRATION_ID=:id',id=MIGRATION)
            if cur.fetchone() != ('APPLIED',): raise RuntimeError('Migration ledger mismatch')
            print('Registry and migration ledger match snapshot')
        else:
            if not exists: raise RuntimeError('Registry missing')
            assert_registry(cur,records)
            cur.execute("select count(*) from user_dependencies where referenced_name='RRL_SNS_QUANTITY_ORIGIN'")
            if cur.fetchone()[0]: raise RuntimeError('Dependent Oracle objects exist; rollback refused')
            cur.execute('lock table RRL_SNS_QUANTITY_ORIGIN in exclusive mode nowait')
            assert_registry(cur,records)
            cur.callproc('dbms_session.set_identifier',['SNS_QREG_ROLLBACK'])
            cur.execute((FOLDER / '002_rollback.sql').read_text(encoding='utf8').rsplit('/',1)[0])
            cur.execute("update RRL_SCHEMA_MIGRATIONS set STATUS='ROLLED_BACK' where MIGRATION_ID=:id and STATUS='APPLIED'",id=MIGRATION)
            if cur.rowcount != 1: raise RuntimeError('Rollback ledger update failed after DDL')
            conn.commit()
            print('Registry dropped after exact snapshot verification; source data unchanged')


if __name__ == '__main__':
    main()
