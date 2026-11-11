"""Read-only preflight; --apply is reserved for later explicit authorization."""
import argparse
import hashlib
import json
import os
import time
from pathlib import Path
from decimal import Decimal

import oracledb
from stock_posting_environment import load_local_oracle_environment

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'db/migrations/2026-11-11_sns_orenburg_blc_correction'
MID = '2026-11-11-sns-orenburg-blc-correction'
FILES = ('snapshot.json','000_preflight.sql','001_apply.sql','002_rollback.sql','003_verify.sql')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_sources():
    manifest = json.loads((FOLDER / 'manifest.json').read_text(encoding='utf8'))
    for name in FILES:
        if digest(FOLDER / name) != manifest['files'][name]:
            raise RuntimeError('Correction file changed: ' + name)
    snapshot = json.loads((FOLDER / 'snapshot.json').read_text(encoding='utf8'))
    for name, expected in snapshot['source_sha256'].items():
        if name.endswith('sns_dispatch_addresses.json'):
            continue
        if digest(ROOT / name) != expected:
            raise RuntimeError('Frozen evidence changed: ' + name)
    name = next(k for k in snapshot['source_sha256'] if k.endswith('sns_dispatch_addresses.json'))
    runtime = json.loads((ROOT / name).read_text(encoding='utf8'))
    for row in snapshot['rows']:
        st = row['st']
        expected = snapshot['selected_runtime'][st]
        current = runtime.get(st)
        if current is None or any(current.get(k) != expected.get(k) for k in ('address','receiver')):
            raise RuntimeError('Selected runtime address/recipient changed: ' + st)
        if current.get('gln') and str(current['gln']) != row['gln']:
            raise RuntimeError('Selected runtime GLN changed: ' + st)
        lat, lon = current.get('lat'), current.get('lon')
        if bool(lat) != bool(lon) or (lat and (Decimal(str(lat)) != Decimal(str(row['new_lat'])) or Decimal(str(lon)) != Decimal(str(row['new_lon'])))):
            raise RuntimeError('Selected runtime coordinates conflict with confirmation: ' + st)
    return snapshot


def plsql(name):
    sql = (FOLDER / name).read_text(encoding='utf8')
    return 'DECLARE' + sql.split('DECLARE', 1)[1].rsplit('/', 1)[0]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true', help='Apply only after a separate user authorization')
    args = parser.parse_args()
    snapshot = verify_sources()
    load_local_oracle_environment()
    defaults = json.loads((ROOT / 'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', defaults['local']['oracleDsn'])
    if dsn.lower() != '127.0.0.1:1521/orcl' or os.environ.get('WMS_ORACLE_USER', 'RABAEV').upper() != 'RABAEV':
        raise RuntimeError('Unexpected Oracle target')
    start = time.perf_counter()
    with oracledb.connect(user=os.environ.get('WMS_ORACLE_USER', 'RABAEV'),
                          password=os.environ['WMS_ORACLE_PASSWORD'], dsn=dsn) as con:
        cur = con.cursor()
        cur.execute('SET TRANSACTION READ ONLY')
        cur.execute('select status from rrl_schema_migrations where migration_id=:id', id=MID)
        status = cur.fetchone()
        if status and status[0] == 'APPLIED' and args.apply:
            cur.execute(plsql('003_verify.sql'))
            con.rollback()
            verify_sources()
            print('Correction already applied; after-image verified, no changes made')
            return
        cur.execute(plsql('000_preflight.sql'))
        con.rollback()
        verify_sources()
        print(f"Read-only preflight passed for {snapshot['count']} ST in {time.perf_counter()-start:.2f}s")
        if args.apply:
            cur.execute(plsql('001_apply.sql'))
            print('Correction applied; run independent verification')


if __name__ == '__main__':
    main()
