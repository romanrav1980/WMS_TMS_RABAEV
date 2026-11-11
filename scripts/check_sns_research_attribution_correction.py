"""Guarded checker for the metadata-only research attribution correction."""
import argparse
import hashlib
import json
import os
from pathlib import Path

import oracledb
from stock_posting_environment import load_local_oracle_environment

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'db/migrations/2026-11-11_sns_research_attribution_correction'
FILES = ('snapshot.json', '000_preflight.sql', '001_apply.sql', '002_rollback.sql', '003_verify.sql')

def verify_sources():
    manifest = json.loads((FOLDER/'manifest.json').read_text(encoding='utf8'))['files']
    for name in FILES:
        if hashlib.sha256((FOLDER/name).read_bytes()).hexdigest() != manifest[name]:
            raise RuntimeError('Frozen correction changed: ' + name)
    snapshot = json.loads((FOLDER/'snapshot.json').read_text(encoding='utf8'))
    for name, digest in snapshot['source_sha256'].items():
        if name.endswith(('sns_dispatch_addresses.json', 'gln_geo_existing_address_coordinates.json')):
            continue
        if hashlib.sha256((ROOT/name).read_bytes()).hexdigest() != digest:
            raise RuntimeError('Prior snapshot changed: ' + name)
    def read(suffix):
        name = next(x for x in snapshot['source_sha256'] if x.endswith(suffix))
        return json.loads((ROOT/name).read_text(encoding='utf8'))
    runtime = read('sns_dispatch_addresses.json')
    geo = read('gln_geo_existing_address_coordinates.json')['addresses']
    fields = ('address', 'receiver', 'lat', 'lon', 'osm', 'source', 'gln', 'coordinate_source', 'city', 'district', 'district_source')
    for st, expected in snapshot['selected_runtime'].items():
        actual = runtime.get(st)
        if actual is None or any(actual.get(k) != expected.get(k) for k in fields):
            raise RuntimeError('Selected runtime changed: ' + st)
    for key, expected in snapshot['selected_geo'].items():
        if geo.get(key) != expected:
            raise RuntimeError('Selected corrected evidence changed: ' + key)
    return snapshot

def plsql(name):
    text = (FOLDER/name).read_text(encoding='utf8')
    return 'DECLARE' + text.split('DECLARE', 1)[1].rsplit('/', 1)[0]

def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--apply', action='store_true'); args = parser.parse_args()
    if args.apply:
        raise RuntimeError('Correction v1 is superseded by v2, which covers 20 records')
    snapshot = verify_sources(); load_local_oracle_environment()
    defaults = json.loads((ROOT/'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', defaults['local']['oracleDsn'])
    if dsn.lower() != '127.0.0.1:1521/orcl' or os.environ.get('WMS_ORACLE_USER', 'RABAEV').upper() != 'RABAEV':
        raise RuntimeError('Unexpected Oracle target')
    with oracledb.connect(user=os.environ.get('WMS_ORACLE_USER', 'RABAEV'), password=os.environ['WMS_ORACLE_PASSWORD'], dsn=dsn) as conn:
        cur = conn.cursor(); cur.execute('set transaction read only')
        cur.execute('select status from rrl_schema_migrations where migration_id=:id', id=snapshot['migration_id']); status = cur.fetchone()
        if status and status[0] == 'APPLIED' and args.apply:
            cur.execute(plsql('003_verify.sql')); conn.rollback(); verify_sources()
            print('Already applied; verified, no changes made'); return
        cur.execute(plsql('000_preflight.sql')); conn.rollback(); verify_sources()
        print(f"Read-only preflight passed for {snapshot['count']} ST")
        if args.apply:
            cur.execute(plsql('001_apply.sql')); print('Correction applied; run independent verification')

if __name__ == '__main__':
    main()
