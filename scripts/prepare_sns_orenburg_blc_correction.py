"""Freeze a read-only Oracle before-image for two owner-confirmed 5Post GLNs."""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path

import oracledb
import prepare_sns_coordinate_migration as base
from build_sns_demo_fixture import pick_orders, ORDERS_SOURCE, LOGISTICS_SOURCE
from stock_posting_environment import load_local_oracle_environment

ROOT = base.ROOT
OUT = ROOT / 'db/migrations/2026-11-11_sns_orenburg_blc_correction'
MID = '2026-11-11-sns-orenburg-blc-correction'
RUNTIME = base.SOURCE
PDF = ROOT / 'tmp/sns_5post_regulations.pdf'
PDF_URL = 'https://fivepost.ru/files/public/%D0%A0%D0%B5%D0%B3%D0%BB%D0%B0%D0%BC%D0%B5%D0%BD%D1%82.pdf'
POINTS = {'4606038309441': ('51.8545537', '55.1509325', None)}
PREVIOUS = [f'2026-11-11-sns-coordinates-batch{i}' for i in range(1, 8)] + ['2026-11-11-sns-5post-gln-correction', '2026-11-11-sns-auchan-gln-correction'] + [f'2026-11-11-sns-coordinates-batch{i}' for i in (15, 9, 10, 11, 12, 13, 14, 16)]


def main():
    if OUT.exists():
        raise SystemExit('Correction snapshot already exists; do not overwrite')
    paths = [RUNTIME, ORDERS_SOURCE, LOGISTICS_SOURCE]
    for i in range(1, 8):
        folder = ROOT / f'db/migrations/2026-11-11_sns_coordinates_batch{i}'
        paths.extend([folder / 'snapshot.json', folder / 'manifest.json'])
    folder = ROOT / 'db/migrations/2026-11-11_sns_5post_gln_correction'
    paths.extend([folder / 'snapshot.json', folder / 'manifest.json'])
    data = {str(p.relative_to(ROOT)): p.read_bytes() for p in paths}
    runtime = json.loads(data[str(RUNTIME.relative_to(ROOT))])
    for i in range(1, 8):
        folder = ROOT / f'db/migrations/2026-11-11_sns_coordinates_batch{i}'
        snap = data[str((folder / 'snapshot.json').relative_to(ROOT))]
        manifest = json.loads(data[str((folder / 'manifest.json').relative_to(ROOT))])
        if hashlib.sha256(snap).hexdigest() != manifest['files']['snapshot.json']:
            raise ValueError(f'Batch {i} snapshot does not match manifest')
    folder = ROOT / 'db/migrations/2026-11-11_sns_5post_gln_correction'
    if hashlib.sha256(data[str((folder / 'snapshot.json').relative_to(ROOT))]).hexdigest() != json.loads(data[str((folder / 'manifest.json').relative_to(ROOT))])['files']['snapshot.json']:
        raise ValueError('5Post correction snapshot does not match manifest')
    selected = {}
    for row in pick_orders():
        hits = row['glns'] & POINTS.keys()
        if not hits:
            continue
        if len(row['glns']) != 1 or len(hits) != 1:
            raise ValueError('Ambiguous GLN in source order')
        gln = next(iter(hits))
        st = f"SNSD-{row['chain'][:3].upper()}-{row['edi']}"
        if st not in {'SNSD-DRI-7710586430','SNSD-DRI-7713596033','SNSD-DRI-7715457999','SNSD-DRI-7717324776','SNSD-DRI-7719202237'}:
            continue
        if st in selected or st not in runtime:
            raise ValueError('Duplicate ST or missing runtime address: ' + st)
        address = str(runtime[st].get('address') or '').casefold().replace('ё', 'е')
        if not all(s in address for s in ('оренбург', 'тихая', '14')):
            raise ValueError('Orenburg BLC address differs from selected object: ' + st)
        selected[st] = (gln, row, runtime[st])
    counts = {g: sum(x[0] == g for x in selected.values()) for g in POINTS}
    if counts != {'4606038309441': 5}:
        raise ValueError(f'Unexpected order coverage: {counts}')
    load_local_oracle_environment()
    config = json.loads((ROOT / 'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', config['local']['oracleDsn'])
    if dsn.lower() != '127.0.0.1:1521/orcl' or os.environ.get('WMS_ORACLE_USER', 'RABAEV').upper() != 'RABAEV':
        raise ValueError('Unexpected Oracle target')
    oracledb.defaults.fetch_decimals = True
    with oracledb.connect(user=os.environ.get('WMS_ORACLE_USER', 'RABAEV'),
                          password=os.environ['WMS_ORACLE_PASSWORD'], dsn=dsn) as con:
        cur = con.cursor()
        cur.execute('SET TRANSACTION READ ONLY')
        cur.execute("select sys_context('USERENV','CURRENT_SCHEMA'),sys_context('USERENV','SERVICE_NAME') from dual")
        schema, service = cur.fetchone()
        if schema != 'RABAEV' or service.lower() != 'orcl':
            raise ValueError('Unexpected schema/service')
        cur.execute("select migration_id,status from rrl_schema_migrations where migration_id like '2026-11-11-sns-coordinates-batch%' or migration_id in ('2026-11-11-sns-5post-gln-correction','2026-11-11-sns-auchan-gln-correction')")
        ledger = dict(cur.fetchall())
        if any(ledger.get(x) != 'APPLIED' for x in PREVIOUS) or MID in ledger:
            raise ValueError('Previous batches not all applied or correction already recorded')
        cur.execute('select count(*) from rrl_schema_migrations where migration_id=:id', id=MID)
        if cur.fetchone()[0]:
            raise ValueError('Correction already recorded')
        cur.execute("""select p.st_number,p.addr,a.shirota,a.dolgota,p.transtask_id
          from rrl_sborka_pallets p left join rrl_addr a on a.addr=p.addr where p.st_number like 'SNSD-%'""")
        found = {}
        for st, addr, old_lat, old_lon, trip in cur:
            if st not in selected:
                continue
            if st in found or not addr or not addr.startswith('SNSD-'):
                raise ValueError('Duplicate or external address: ' + st)
            gln, order, place = selected[st]
            new_lat, new_lon, page = POINTS[gln]
            if base.number(old_lat) != base.number('51.8545537') or base.number(old_lon) != base.number('55.1509325'):
                raise ValueError('Unexpected existing coordinate: ' + st)
            found[st] = {'st': st, 'addr': addr, 'old_lat': base.number(old_lat), 'old_lon': base.number(old_lon),
                         'new_lat': base.number(new_lat), 'new_lon': base.number(new_lon), 'trip': trip,
                         'gln': gln, 'runtime_address': place.get('address'),
                         'evidence': {'url': 'https://www.openstreetmap.org/way/232699698', 'kind': 'orenburg_direct_blc_address', 'confirmation': 'Direct BLC address Tikhaya 14 takes priority for these orders; GLN directory Tikhaya 30 conflicts; X5 facility affiliation and gate unconfirmed', 'gln_address_url': 'https://redmine.kb99.pro/attachments/1750'}}
        if set(found) != set(selected):
            raise ValueError('Selected ST missing or duplicated in Oracle')
        addresses = {r['addr'] for r in found.values()}
        if len(addresses) != len(found):
            raise ValueError('Selected addresses are shared')
        cur.execute("select addr,count(*) from rrl_sborka_pallets where addr like 'SNSD-%' group by addr having count(*)<>1")
        if addresses & {r[0] for r in cur}:
            raise ValueError('Selected address is shared with another ST')
        cur.execute("select addr,count(*) from rrl_addr where addr like 'SNSD-%' group by addr having count(*)<>1")
        if addresses & {r[0] for r in cur}:
            raise ValueError('Selected address duplicated')
        cur.execute("select from_addr,to_addr from rrl_addr_distance_matrix where from_addr like 'SNSD-%' or to_addr like 'SNSD-%'")
        if any(a in addresses or b in addresses for a, b in cur):
            raise ValueError('Affected distance matrix entries exist')
    for name, original in data.items():
        if (ROOT / name).read_bytes() != original:
            raise ValueError('Source changed during snapshot: ' + name)
    batch5 = json.loads((ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch1/snapshot.json').read_text(encoding='utf8'))
    prior = {r['st']: r for r in batch5['rows']}
    if any(st not in prior or prior[st]['addr'] != row['addr'] or base.number(prior[st]['new_lat']) != row['old_lat'] or base.number(prior[st]['new_lon']) != row['old_lon'] for st, row in found.items()):
        raise ValueError('Correction does not overlay batch1 exactly')
    rows = sorted(found.values(), key=lambda x: x['st'])
    snapshot = {'migration_id': MID, 'prepared_at_utc': datetime.now(timezone.utc).isoformat(),
                'source_sha256': {k: hashlib.sha256(v).hexdigest() for k,v in data.items()},
                'count': len(rows), 'counts_by_gln': counts, 'rows': rows,
                'selected_runtime': {r['st']: runtime[r['st']] for r in rows}}
    base.MID = MID
    original_payload = base.payload
    def with_trips(items):
        return original_payload(items) + ''.join(f"\n  v({i}).trip := {base.lit(row['trip'])};" for i,row in enumerate(items, 1))
    base.payload = with_trips
    def sql(mode):
        text = base.block(rows, mode).replace('new_lon NUMBER);', 'new_lon NUMBER, trip NUMBER);')
        text = text.replace('lat NUMBER; lon NUMBER; dummy VARCHAR2(255);', 'lat NUMBER; lon NUMBER; trip NUMBER; dummy VARCHAR2(255);')
        text = text.replace('SELECT ADDR INTO dummy FROM RRL_SBORKA_PALLETS', 'SELECT ADDR,TRANSTASK_ID INTO dummy,trip FROM RRL_SBORKA_PALLETS')
        if mode == 'apply':
            marker = f"  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='{MID}'\n    AND STATUS='ABSENT';"
            replay = f"""  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='{MID}' AND STATUS='APPLIED';
  IF n=1 THEN
    FOR i IN 1..v.COUNT LOOP
      SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS WHERE ST_NUMBER=v(i).st;
      IF n<>1 THEN RAISE_APPLICATION_ERROR(-20005,'ST not unique'); END IF;
      SELECT COUNT(*) INTO n FROM RRL_ADDR WHERE ADDR=v(i).addr;
      IF n<>1 THEN RAISE_APPLICATION_ERROR(-20008,'Address not unique'); END IF;
      SELECT COUNT(*) INTO n FROM RRL_SBORKA_PALLETS p JOIN RRL_ADDR a ON a.ADDR=p.ADDR
       WHERE p.ST_NUMBER=v(i).st AND p.ADDR=v(i).addr AND a.SHIROTA=v(i).new_lat AND a.DOLGOTA=v(i).new_lon;
      IF n<>1 THEN RAISE_APPLICATION_ERROR(-20016,'Applied snapshot changed'); END IF;
    END LOOP;
    RETURN;
  END IF;
"""
            if marker not in text:
                raise ValueError('Cannot inject replay guard')
            text = text.replace(marker, replay + marker, 1)
        if mode in ('apply', 'preflight'):
            marker = '  FOR i IN 1..v.COUNT LOOP\n    IF v(i).st'
            ids = ','.join(base.sqlstr(x) for x in PREVIOUS)
            text = text.replace(marker, f"  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ({ids}) AND STATUS='APPLIED';\n  IF n<>17 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches and correction must remain applied'); END IF;\n" + marker, 1)
            marker = "    IF dummy IS NULL OR dummy<>v(i).addr THEN RAISE_APPLICATION_ERROR(-20006,'ST address changed'); END IF;"
            text = text.replace(marker, marker + "\n    IF (trip IS NULL AND v(i).trip IS NOT NULL) OR (trip IS NOT NULL AND v(i).trip IS NULL) OR (trip IS NOT NULL AND v(i).trip IS NOT NULL AND trip<>v(i).trip) THEN RAISE_APPLICATION_ERROR(-20013,'Trip assignment changed'); END IF;")
        return text
    OUT.mkdir(parents=True)
    (OUT / 'snapshot.json').write_text(json.dumps(snapshot, ensure_ascii=False, indent=2, default=str)+'\n', encoding='utf8')
    for name, mode in [('000_preflight.sql','preflight'),('001_apply.sql','apply'),('002_rollback.sql','rollback'),('003_verify.sql','verify')]:
        (OUT / name).write_text(sql(mode), encoding='utf8')
    files = ('snapshot.json','000_preflight.sql','001_apply.sql','002_rollback.sql','003_verify.sql')
    (OUT / 'manifest.json').write_text(json.dumps({'files': {x: hashlib.sha256((OUT/x).read_bytes()).hexdigest() for x in files}}, indent=2)+'\n', encoding='utf8')
    print(json.dumps({'counts': counts, 'changed': sum(r['old_lat'] != r['new_lat'] or r['old_lon'] != r['new_lon'] for r in rows),
                      'already_correct': sum(r['old_lat'] == r['new_lat'] and r['old_lon'] == r['new_lon'] for r in rows),
                      'assigned': sum(r['trip'] is not None for r in rows)}))


if __name__ == '__main__':
    main()
