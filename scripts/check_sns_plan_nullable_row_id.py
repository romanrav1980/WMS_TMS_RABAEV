"""Preflight and apply a one-predicate fix to the live transport plan rules."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import oracledb
from stock_posting_environment import load_local_oracle_environment

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'db/migrations/2026-11-11_sns_plan_nullable_row_id'
MID = '2026-11-11-sns-plan-nullable-row-id'

def source(cur):
    cur.execute("select text from user_source where name='RRL_TRANSPORT_PLAN_RULES' and type='PACKAGE BODY' order by line")
    return ''.join(row[0] for row in cur)

def verify_files():
    manifest = json.loads((FOLDER/'manifest.json').read_text(encoding='utf8'))
    for name, digest in manifest['files'].items():
        if hashlib.sha256((FOLDER/name).read_bytes()).hexdigest() != digest:
            raise RuntimeError('Migration file changed: '+name)
    return manifest

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--apply',action='store_true');args=parser.parse_args()
    manifest=verify_files();load_local_oracle_environment()
    defaults=json.loads((ROOT/'config/project.defaults.json').read_text(encoding='utf8'))
    dsn=os.environ.get('WMS_ORACLE_DSN',defaults['local']['oracleDsn'])
    if dsn.lower()!='127.0.0.1:1521/orcl' or os.environ.get('WMS_ORACLE_USER','RABAEV').upper()!='RABAEV':raise RuntimeError('Unexpected target')
    with oracledb.connect(user=os.environ.get('WMS_ORACLE_USER','RABAEV'),password=os.environ['WMS_ORACLE_PASSWORD'],dsn=dsn) as conn:
        cur=conn.cursor();cur.execute("select sys_context('USERENV','CURRENT_SCHEMA'),sys_context('USERENV','SERVICE_NAME') from dual")
        schema,service=cur.fetchone()
        if schema!='RABAEV' or service.lower()!='orcl':raise RuntimeError('Unexpected schema')
        cur.execute("select count(*) from user_objects where status='INVALID'");invalid=cur.fetchone()[0]
        if invalid:raise RuntimeError('Unexpected invalid objects: '+str(invalid))
        cur.execute('select status from rrl_schema_migrations where migration_id=:id',id=MID);status=cur.fetchone()
        live=source(cur); old=hashlib.sha256(live.encode()).hexdigest()
        apply=(FOLDER/'001_apply.sql').read_text(encoding='utf8').removeprefix('create or replace ').removesuffix('\n/\n')+'\n'
        if status and status[0]=='APPLIED':
            if live.rstrip()!=apply.rstrip():raise RuntimeError('Applied package differs from snapshot')
            print('Already applied; source verified');return
        if status or old!=manifest['live_source_sha256']:raise RuntimeError('Ledger or live source changed')
        print('Read-only preflight passed; current package and invalid baseline verified')
        if not args.apply:return
        verify_files()
        cur.execute((FOLDER/'001_apply.sql').read_text(encoding='utf8').rsplit('/',1)[0])
        cur.execute("select count(*) from user_errors where name='RRL_TRANSPORT_PLAN_RULES'")
        if cur.fetchone()[0] or source(cur).rstrip()!=apply.rstrip():raise RuntimeError('Applied body invalid or source mismatch; inspect and restore with guarded rollback')
        cur.execute("""insert into rrl_schema_migrations(migration_id,description,script_name,rollback_script,status)
          values (:id,:description,'001_apply.sql','002_rollback.sql','APPLIED')""",id=MID,description='Respect nullable legacy row IDs in declared weight check')
        conn.commit();print('Applied and recorded; verify native weight and live package')
if __name__=='__main__':main()
