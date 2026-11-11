"""Check the frozen SNS batch; --apply is for a later explicitly authorized run."""
import argparse
import hashlib
import json
import os
import time
from pathlib import Path

import oracledb
from stock_posting_environment import load_local_oracle_environment

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch86'
FILES = ('snapshot.json', '000_preflight.sql', '001_apply.sql', '002_rollback.sql', '003_verify.sql')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_sources():
    manifest = json.loads((FOLDER / 'manifest.json').read_text(encoding='utf8'))
    for name in FILES:
        if digest(FOLDER / name) != manifest['files'][name]:
            raise RuntimeError('Batch file changed: ' + name)
    snapshot = json.loads((FOLDER / 'snapshot.json').read_text(encoding='utf8'))
    blocked = {'4607043100917', '4606038231667', '4606038291920'}
    if any(str(row.get('evidence', {}).get('gln', '')) in blocked for row in snapshot['rows']):
        raise RuntimeError('Snapshot includes a GLN with disputed coordinates')
    for name, expected in snapshot['source_sha256'].items():
        # These three live directories are checked by relevant entries below;
        # additions for a later batch do not invalidate unchanged selected rows.
        if name.endswith(('sns_dispatch_addresses.json', 'gln_geo_5post_verified.json', 'sns_gln_geography_research_202610.json', 'sns_metro_liquimoly_verified.json', 'gln_geo_coordinate_other.json', 'gln_geo_existing_address_coordinates.json')):
            continue
        if digest(ROOT / name) != expected:
            raise RuntimeError('Frozen source changed: ' + name)
    def source(suffix):
        name = next(k for k in snapshot['source_sha256'] if k.endswith(suffix))
        return json.loads((ROOT / name).read_text(encoding='utf8'))
    address_evidence = source('gln_geo_existing_address_coordinates.json')['addresses']
    for key, expected in snapshot['selected_address_evidence'].items():
        if address_evidence.get(key) != expected:
            raise RuntimeError('Selected address evidence changed: ' + key)
    runtime = source('sns_dispatch_addresses.json')
    evidence = {row['st']: row['evidence']['kind'] for row in snapshot['rows']}
    for st, expected in snapshot['selected_runtime'].items():
        current = runtime.get(st)
        relevant = ('address', 'receiver', 'lat', 'lon', 'osm', 'source', 'gln', 'coordinate_source', 'city', 'district', 'district_source')
        if evidence[st] == '5post_pdf':
            relevant += ('city',)
        if current is None or any(current.get(k) != expected.get(k) for k in relevant):
            raise RuntimeError('Selected runtime record changed: ' + st)
    verified = source('gln_geo_5post_verified.json')
    research = {r['gln']: r for r in source('sns_gln_geography_research_202610.json')}
    for gln, expected in snapshot['selected_5post_verified'].items():
        if verified.get(gln) != expected:
            raise RuntimeError('Selected 5Post evidence changed: ' + gln)
    for gln, expected in snapshot['selected_5post_research'].items():
        if research.get(gln) != expected:
            raise RuntimeError('Selected research evidence changed: ' + gln)
    metro = source('sns_metro_liquimoly_verified.json')
    for key, expected in snapshot['selected_metro'].items():
        if metro.get(key) != expected:
            raise RuntimeError('Selected METRO evidence changed: ' + key)
    other = source('gln_geo_coordinate_other.json')
    for gln, expected in snapshot['selected_other'].items():
        if other.get(gln) != expected:
            raise RuntimeError('Selected GLN coordinates changed: ' + gln)
    return snapshot


def plsql(name):
    text = (FOLDER / name).read_text(encoding='utf8')
    return 'DECLARE' + text.split('DECLARE', 1)[1].rsplit('/', 1)[0]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true', help='Apply only after separate user authorization')
    args = parser.parse_args()
    if args.apply:
        raise RuntimeError('Batch86 is superseded by batch89 after source attribution correction')
    snapshot = verify_sources()
    if args.apply and any(not item.get('lat') or not item.get('lon') for item in snapshot['selected_runtime'].values()):
        raise RuntimeError('Runtime coordinates absent in snapshot; rebuild and prepare a fresh batch before applying')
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
        cur.execute("select status from rrl_schema_migrations where migration_id='2026-11-11-sns-coordinates-batch86'")
        status = cur.fetchone()
        if status and status[0] == 'APPLIED' and args.apply:
            cur.execute(plsql('003_verify.sql'))
            con.rollback()
            verify_sources()
            print('Batch already applied; snapshot verified, no changes made')
            return
        for number in (15, 9, 10, 11, 12, 13, 14, 16, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 42, 39, 40, 41, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85):
            prior = ROOT / f'db/migrations/2026-11-11_sns_coordinates_batch{number}/003_verify.sql'
            text = prior.read_text(encoding='utf8')
            cur.execute('DECLARE' + text.split('DECLARE', 1)[1].rsplit('/', 1)[0])
        correction = ROOT / 'db/migrations/2026-11-11_sns_serov_gln_correction/003_verify.sql'
        text = correction.read_text(encoding='utf8')
        cur.execute('DECLARE' + text.split('DECLARE', 1)[1].rsplit('/', 1)[0])
        cur.execute(plsql('000_preflight.sql'))
        con.rollback()
        verify_sources()
        print(f"Read-only preflight passed for {snapshot['count']} ST; {time.perf_counter()-start:.2f}s")
        if args.apply:
            cur.execute(plsql('001_apply.sql'))
            print('Batch applied; run separate post-application verification')


if __name__ == '__main__':
    main()
