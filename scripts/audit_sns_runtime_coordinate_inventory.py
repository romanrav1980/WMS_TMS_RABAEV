"""Read-only comparison of SNS runtime coordinates, Oracle and applied evidence."""
import base64
import collections
import hashlib
import json
import os
import sys
import urllib.request
from decimal import Decimal, InvalidOperation
from pathlib import Path

import oracledb
from stock_posting_environment import load_local_oracle_environment

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / 'api/wms_api_server/runtime/sns_dispatch_addresses.json'
OUT = ROOT / 'tmp/sns_runtime_coordinate_inventory.json'

def number(value):
    try:
        result = Decimal(str(value))
        return result if result.is_finite() else None
    except (InvalidOperation, ValueError, TypeError):
        return None

def main():
    blob = RUNTIME.read_bytes()
    source = json.loads(blob)
    load_local_oracle_environment()
    config = json.loads((ROOT / 'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', config['local']['oracleDsn'])
    if dsn.lower() != '127.0.0.1:1521/orcl' or os.environ.get('WMS_ORACLE_USER', 'RABAEV').upper() != 'RABAEV':
        raise RuntimeError('Unexpected Oracle target')
    with oracledb.connect(user=os.environ.get('WMS_ORACLE_USER', 'RABAEV'), password=os.environ['WMS_ORACLE_PASSWORD'], dsn=dsn) as conn:
        cur = conn.cursor()
        cur.execute('set transaction read only')
        cur.execute("select p.st_number,p.addr,a.shirota,a.dolgota,p.transtask_id from rrl_sborka_pallets p left join rrl_addr a on a.addr=p.addr where p.st_number like 'SNSD-%'")
        oracle = collections.defaultdict(list)
        for st, address, lat, lon, trip in cur:
            oracle[st].append((address, number(lat), number(lon), trip))
        cur.execute("select addr,count(*) from rrl_sborka_pallets group by addr having count(*)>1")
        shared = {row[0] for row in cur}
        cur.execute("select from_addr,to_addr from rrl_addr_distance_matrix where from_addr like 'SNSD-%' or to_addr like 'SNSD-%'")
        matrix = {value for row in cur for value in row if value}
        conn.rollback()
    token = base64.b64encode(b'admin:admin123').decode()
    req = urllib.request.Request('http://127.0.0.1:8088/api/admin/transport/sns-coordinate-evidence', headers={'Authorization': 'Basic ' + token})
    with urllib.request.urlopen(req, timeout=30) as response:
        evidence = json.load(response)
    if RUNTIME.read_bytes() != blob:
        raise RuntimeError('Runtime changed during read-only audit; retry')
    rows = []
    for st, item in source.items():
        lat, lon = number(item.get('lat')), number(item.get('lon'))
        if lat is None and lon is None:
            continue
        if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180) or not lat or not lon:
            rows.append({'st': st, 'status': 'invalid_runtime_coordinate'}); continue
        found = oracle.get(st, [])
        if len(found) != 1:
            rows.append({'st': st, 'status': 'missing_or_ambiguous_order'}); continue
        address, old_lat, old_lon, trip = found[0]
        if not address or not address.startswith('SNSD-'):
            status = 'external_or_missing_address'
        elif address in shared:
            status = 'shared_address'
        elif address in matrix:
            status = 'matrix_dependency'
        elif old_lat == lat and old_lon == lon:
            status = 'same_coordinate'
        else:
            status = 'coordinate_differs'
        proof = evidence.get(st, {})
        supported = bool(proof and not proof.get('blocked') and proof.get('addr') == address
                         and number(proof.get('lat')) == lat and number(proof.get('lon')) == lon)
        rows.append({'st': st, 'status': status, 'addr': address, 'trip': trip,
                     'old_lat': str(old_lat) if old_lat is not None else None,
                     'old_lon': str(old_lon) if old_lon is not None else None,
                     'lat': str(lat), 'lon': str(lon), 'applied_evidence_matches': supported,
                     'runtime_source': item.get('coordinate_source') or item.get('osm') or item.get('source'),
                     'address': item.get('address'), 'receiver': item.get('receiver'), 'gln': item.get('gln')})
    counts = collections.Counter((r['status'], r.get('applied_evidence_matches', False)) for r in rows)
    summary = {'runtime_sha256': hashlib.sha256(blob).hexdigest(), 'runtime_orders': len(source),
               'oracle_st': len(oracle), 'gps_rows': len(rows),
               'counts': [{'status': k[0], 'evidence_matches': k[1], 'count': v} for k,v in sorted(counts.items())],
               'assigned_gps': sum(r.get('trip') is not None for r in rows)}
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({'summary': summary, 'rows': rows}, ensure_ascii=False, indent=2, default=str)+'\n', encoding='utf8')
    print(json.dumps(summary, ensure_ascii=False))

if __name__ == '__main__':
    main()
