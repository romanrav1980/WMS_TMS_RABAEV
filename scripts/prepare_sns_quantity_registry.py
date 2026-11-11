"""Snapshot current SNS metric provenance for a guarded registry migration; read only."""
import hashlib
import json
import os
from collections import Counter
from pathlib import Path

import oracledb
from stock_posting_environment import load_local_oracle_environment

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'db/migrations/2026-11-11_sns_quantity_registry'


def main():
    load_local_oracle_environment()
    oracledb.defaults.fetch_decimals = True
    defaults = json.loads((ROOT / 'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', defaults['local']['oracleDsn'])
    user = os.environ.get('WMS_ORACLE_USER', 'RABAEV')
    if dsn.lower() != '127.0.0.1:1521/orcl' or user.upper() != 'RABAEV':
        raise RuntimeError('Unexpected Oracle target')
    with oracledb.connect(user=user, password=os.environ['WMS_ORACLE_PASSWORD'], dsn=dsn) as conn:
        cur = conn.cursor()
        cur.execute("""select p.id,p.st_number,p.pallet_uid,p.prim,p.transtask_id,
                r.quantity,r.order_weight,r.taresize,r.pack_count,r.ei
            from rrl_sborka_pallets p left join rrl_sborka_pallet_rows r on r.pallet_uid=p.pallet_uid
            where p.st_number like 'SNSD-%' order by p.id""")
        columns = [item[0].lower() for item in cur.description]
        records = [dict(zip(columns, row)) for row in cur.fetchall()]
    if len(records) != 2016 or len({r['id'] for r in records}) != 2016 or len({r['st_number'] for r in records}) != 2016:
        raise RuntimeError('Expected 2016 unique order rows; source changed, no snapshot written')
    missing = set(json.loads((ROOT / 'api/wms_api_server/app/modules/transport/infrastructure/sns_missing_boxes.json').read_text(encoding='utf8'))['orders'])
    counts = Counter()
    for row in records:
        row['id'] = int(row['id'])
        if row['transtask_id'] is not None:
            row['transtask_id'] = int(row['transtask_id'])
        note = (row['prim'] or '').lower()
        row['boxes_origin'] = ('ESTIMATED_GLOBAL_MEDIAN' if 'короба: оценка по общей выборке' in note else
                               'MISSING_SOURCE' if row['st_number'] in missing else
                               'NOT_MARKED_ESTIMATED' if row['st_number'].startswith('SNSD-TOB-') else 'NOT_APPLICABLE')
        for metric, marker in (('weight', 'вес рассчитан'), ('volume', 'объём рассчитан')):
            row[metric + '_origin'] = ('ESTIMATED_GLOBAL_MEDIAN_BOXES' if row['boxes_origin'] == 'ESTIMATED_GLOBAL_MEDIAN' else
                                       'ESTIMATED_CATEGORY_RATIO') if marker in note else 'NOT_MARKED_ESTIMATED'
            counts[metric + '_estimated'] += int(marker in note)
        counts['boxes_estimated'] += int(row['boxes_origin'] == 'ESTIMATED_GLOBAL_MEDIAN')
        for field in ('quantity', 'order_weight', 'taresize', 'pack_count'):
            if row[field] is not None:
                row[field] = str(row[field])
    if counts != {'weight_estimated': 1578, 'volume_estimated': 1578, 'boxes_estimated': 69}:
        raise RuntimeError('Current provenance disagrees with the audit: ' + repr(dict(counts)))
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / 'snapshot_exact.json'
    if path.exists():
        raise RuntimeError('Snapshot already exists; do not overwrite it')
    data = json.dumps({'counts': dict(counts), 'records': records}, ensure_ascii=False, indent=2) + '\n'
    path.write_text(data, encoding='utf8')
    print('Read-only snapshot:', len(records), 'orders;', dict(counts), 'sha256', hashlib.sha256(path.read_bytes()).hexdigest())


if __name__ == '__main__':
    main()
