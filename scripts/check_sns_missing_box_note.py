"""Check and transactionally apply the SNS missing-source note; never seed."""
import argparse
import hashlib
import json
import os
from pathlib import Path

import oracledb
from stock_posting_environment import load_local_oracle_environment

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'db/migrations/2026-11-11_sns_missing_box_provenance'
INPUT = ROOT / 'api/wms_api_server/app/modules/transport/infrastructure/sns_missing_boxes.json'


def check_files():
    manifest = json.loads((FOLDER / 'manifest.json').read_text(encoding='utf8'))['files']
    for name, digest in manifest.items():
        if hashlib.sha256((FOLDER / name).read_bytes()).hexdigest() != digest:
            raise RuntimeError('Frozen file changed: ' + name)
    snapshot = json.loads((FOLDER / 'snapshot.json').read_text(encoding='utf8'))
    if hashlib.sha256(INPUT.read_bytes()).hexdigest() != snapshot['manifest_sha256']:
        raise RuntimeError('Source manifest changed')
    sources = json.loads(INPUT.read_text(encoding='utf8'))['source_sha256']
    for path in (ROOT / 'SNS График поставок/EXPORT1.XLSX', ROOT / 'SNS График поставок/data/october.json'):
        if hashlib.sha256(path.read_bytes()).hexdigest() != sources[path.name]:
            raise RuntimeError('Source export changed: ' + path.name)
    return snapshot


def run(cur, name):
    text = (FOLDER / name).read_text(encoding='utf8')
    cur.execute(text.rsplit('/', 1)[0])


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--apply', action='store_true'); args = parser.parse_args()
    snapshot = check_files(); load_local_oracle_environment()
    defaults = json.loads((ROOT / 'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', defaults['local']['oracleDsn'])
    if dsn.lower() != '127.0.0.1:1521/orcl' or os.environ.get('WMS_ORACLE_USER', 'RABAEV').upper() != 'RABAEV':
        raise RuntimeError('Unexpected Oracle target')
    with oracledb.connect(user=os.environ.get('WMS_ORACLE_USER', 'RABAEV'), password=os.environ['WMS_ORACLE_PASSWORD'], dsn=dsn) as conn:
        cur = conn.cursor()
        cur.execute('select status from rrl_schema_migrations where migration_id=:id', id=snapshot['migration_id'])
        status = cur.fetchone()
        if status and status[0] == 'APPLIED':
            run(cur, '003_verify.sql'); conn.rollback(); check_files()
            print('Already applied; verified, no changes made'); return
        run(cur, '000_preflight.sql'); conn.rollback(); check_files()
        print('Guarded preflight passed for', len(snapshot['rows']), 'unprocessed orders')
        if args.apply:
            run(cur, '001_apply.sql'); check_files(); conn.commit()
            print('Provenance notes applied; numeric values unchanged')


if __name__ == '__main__':
    main()
