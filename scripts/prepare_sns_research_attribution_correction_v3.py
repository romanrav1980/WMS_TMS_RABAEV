"""Prepare a guarded metadata-only evidence correction for eight applied SNS orders."""
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path

import oracledb
import prepare_sns_coordinate_migration as base
from stock_posting_environment import load_local_oracle_environment

ROOT = base.ROOT
OUT = ROOT / 'db/migrations/2026-11-11_sns_research_attribution_correction_v3'
MID = '2026-11-11-sns-research-attribution-correction-v3'
GEO = next(ROOT.glob('SNS*/data/gln_geo_existing_address_coordinates.json'))
RUNTIME = base.SOURCE

def main():
    if OUT.exists():
        raise SystemExit('Correction already exists; do not overwrite')
    paths = [RUNTIME, GEO]
    prior = {}
    for number, latitude in ((81, '61.285753'), (82, '44.872323')):
        folder = ROOT / f'db/migrations/2026-11-11_sns_coordinates_batch{number}'
        paths += [folder / 'snapshot.json', folder / 'manifest.json']
        blob = (folder / 'snapshot.json').read_bytes()
        if hashlib.sha256(blob).hexdigest() != json.loads((folder / 'manifest.json').read_text(encoding='utf8'))['files']['snapshot.json']:
            raise ValueError('Prior snapshot hash mismatch')
        for row in json.loads(blob)['rows']:
            if str(row['new_lat']) == latitude:
                prior[row['st']] = row
    for folder_name, latitude in (('2026-11-11_sns_coordinates_batch38', '45.201693'), ('2026-11-11_sns_orenburg_blc_correction', '51.8545537'), ('2026-11-11_sns_coordinates_batch43', '55.000988')):
        folder = ROOT / 'db/migrations' / folder_name
        paths += [folder / 'snapshot.json', folder / 'manifest.json']
        blob = (folder / 'snapshot.json').read_bytes()
        if hashlib.sha256(blob).hexdigest() != json.loads((folder / 'manifest.json').read_text(encoding='utf8'))['files']['snapshot.json']:
            raise ValueError('Additional prior snapshot hash mismatch')
        for row in json.loads(blob)['rows']:
            if str(row['new_lat']) == latitude:
                if row['st'] in prior: raise ValueError('Overlapping prior orders')
                prior[row['st']] = row
    if len(prior) != 24:
        raise ValueError('Expected 24 prior orders')
    data = {str(p.relative_to(ROOT)): p.read_bytes() for p in paths}
    runtime = json.loads(data[str(RUNTIME.relative_to(ROOT))])
    geo = json.loads(data[str(GEO.relative_to(ROOT))])['addresses']
    selected_geo = {}
    for key, item in geo.items():
        hits = set(item.get('order_ids', [])) & prior.keys()
        if hits:
            selected_geo[key] = item
    if len(selected_geo) != 5:
        raise ValueError('Expected five corrected evidence records')
    for st, row in prior.items():
        item = runtime.get(st)
        matches = [x for x in selected_geo.values() if st in x.get('order_ids', [])]
        if not item or len(matches) != 1 or base.number(item.get('lat')) != base.number(row['new_lat']) or base.number(item.get('lon')) != base.number(row['new_lon']):
            raise ValueError('Runtime coordinates or evidence do not match: ' + st)
        text = str(matches[0].get('verification') or '').lower()
        if any(x in text for x in ('user requested', 'user-supplied', 'owner selected', 'user provided')):
            raise ValueError('Uncorrected attribution remains: ' + st)
    load_local_oracle_environment()
    defaults = json.loads((ROOT / 'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', defaults['local']['oracleDsn'])
    if dsn.lower() != '127.0.0.1:1521/orcl' or os.environ.get('WMS_ORACLE_USER', 'RABAEV').upper() != 'RABAEV':
        raise ValueError('Unexpected Oracle target')
    with oracledb.connect(user=os.environ.get('WMS_ORACLE_USER', 'RABAEV'), password=os.environ['WMS_ORACLE_PASSWORD'], dsn=dsn) as conn:
        cur = conn.cursor(); cur.execute('set transaction read only')
        cur.execute("select migration_id,status from rrl_schema_migrations where migration_id in (:a,:b,:c,:d,:e,:f)", a=MID, b='2026-11-11-sns-coordinates-batch81', c='2026-11-11-sns-coordinates-batch82', d='2026-11-11-sns-coordinates-batch38', e='2026-11-11-sns-orenburg-blc-correction', f='2026-11-11-sns-coordinates-batch43')
        ledger = dict(cur.fetchall())
        if MID in ledger or any(ledger.get('2026-11-11-sns-coordinates-batch'+str(n)) != 'APPLIED' for n in (38,43,81,82)) or ledger.get('2026-11-11-sns-orenburg-blc-correction') != 'APPLIED':
            raise ValueError('Prior batches not applied or correction already recorded')
        cur.execute("select p.st_number,p.addr,a.shirota,a.dolgota,p.transtask_id from rrl_sborka_pallets p left join rrl_addr a on a.addr=p.addr where p.st_number like 'SNSD-%'")
        found = {}
        for st, addr, lat, lon, trip in cur:
            if st not in prior: continue
            old = prior[st]
            if st in found or addr != old['addr'] or not addr.startswith('SNSD-') or base.number(lat) != base.number(old['new_lat']) or base.number(lon) != base.number(old['new_lon']):
                raise ValueError('Prior order, address or coordinate changed: ' + st)
            corrected = next(x for x in selected_geo.values() if st in x.get('order_ids', []))
            found[st] = {'st': st, 'addr': addr, 'old_lat': base.number(lat), 'old_lon': base.number(lon),
                         'new_lat': base.number(lat), 'new_lon': base.number(lon), 'trip': trip,
                         'evidence': {'kind': 'research_attribution_correction', 'url': corrected['source'],
                                      'verification': corrected.get('verification'), 'precision': corrected.get('precision'),
                                      'location_quality': corrected.get('location_quality'), 'additional_sources': corrected.get('additional_sources', []),
                                      'alternative_coordinates': corrected.get('alternative_coordinates')},
                         'previous_evidence': old['evidence']}
        if set(found) != set(prior) or len({r['addr'] for r in found.values()}) != 24:
            raise ValueError('Missing, duplicated or shared selected addresses')
        cur.execute('select addr,count(*) from rrl_sborka_pallets group by addr having count(*)>1')
        if {r['addr'] for r in found.values()} & {row[0] for row in cur}:
            raise ValueError('Selected address is shared')
        cur.execute("select from_addr,to_addr from rrl_addr_distance_matrix where from_addr like 'SNSD-%' or to_addr like 'SNSD-%'")
        if any(a in {r['addr'] for r in found.values()} or b in {r['addr'] for r in found.values()} for a,b in cur):
            raise ValueError('Affected distance matrix entries exist')
        conn.rollback()
    for name, blob in data.items():
        if (ROOT / name).read_bytes() != blob:
            raise ValueError('Source changed during preparation: ' + name)
    rows = sorted(found.values(), key=lambda r: r['st'])
    snapshot = {'migration_id': MID, 'prepared_at_utc': datetime.now(timezone.utc).isoformat(),
                'source_sha256': {k: hashlib.sha256(v).hexdigest() for k,v in data.items()},
                'count': len(rows), 'rows': rows, 'selected_runtime': {r['st']: runtime[r['st']] for r in rows},
                'selected_geo': selected_geo}
    base.MID = MID
    original = base.payload
    def payload(items):
        return original(items) + ''.join(f"\n  v({i}).trip := {base.lit(row['trip'])};" for i,row in enumerate(items, 1))
    base.payload = payload
    def sql(mode):
        text = base.block(rows, mode).replace('new_lon NUMBER);', 'new_lon NUMBER, trip NUMBER);')
        text = text.replace('lat NUMBER; lon NUMBER; dummy VARCHAR2(255);', 'lat NUMBER; lon NUMBER; trip NUMBER; dummy VARCHAR2(255);')
        text = text.replace('SELECT ADDR INTO dummy FROM RRL_SBORKA_PALLETS', 'SELECT ADDR,TRANSTASK_ID INTO dummy,trip FROM RRL_SBORKA_PALLETS')
        if mode in ('preflight', 'apply'):
            prior_marker = '  FOR i IN 1..v.COUNT LOOP\n    IF v(i).st'
            prior_guard = "  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('2026-11-11-sns-coordinates-batch81','2026-11-11-sns-coordinates-batch82','2026-11-11-sns-coordinates-batch38','2026-11-11-sns-orenburg-blc-correction','2026-11-11-sns-coordinates-batch43') AND STATUS='APPLIED';\n  IF n<>5 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches must remain applied'); END IF;\n"
            if prior_marker not in text: raise ValueError('Prior batch guard marker missing')
            text = text.replace(prior_marker, prior_guard + prior_marker, 1)
            marker = "    IF dummy IS NULL OR dummy<>v(i).addr THEN RAISE_APPLICATION_ERROR(-20006,'ST address changed'); END IF;"
            guard = "\n    IF (trip IS NULL AND v(i).trip IS NOT NULL) OR (trip IS NOT NULL AND v(i).trip IS NULL) OR (trip IS NOT NULL AND v(i).trip IS NOT NULL AND trip<>v(i).trip) THEN RAISE_APPLICATION_ERROR(-20013,'Trip assignment changed'); END IF;"
            if marker not in text: raise ValueError('Assignment guard marker missing')
            text = text.replace(marker, marker + guard)
        if mode in ('apply', 'rollback'):
            prefix = 'new' if mode == 'apply' else 'old'
            old = f"    UPDATE RRL_ADDR SET SHIROTA=v(i).{prefix}_lat, DOLGOTA=v(i).{prefix}_lon\n     WHERE ADDR=v(i).addr;\n    IF SQL%ROWCOUNT <> 1 THEN RAISE_APPLICATION_ERROR(-20010,'Address update count'); END IF;"
            new = f"    SELECT COUNT(*) INTO n FROM RRL_ADDR WHERE ADDR=v(i).addr AND SHIROTA=v(i).{prefix}_lat AND DOLGOTA=v(i).{prefix}_lon;\n    IF n <> 1 THEN RAISE_APPLICATION_ERROR(-20010,'Address verification count'); END IF;"
            if old not in text: raise ValueError('Metadata-only guard marker missing')
            text = text.replace(old, new)
        return text
    OUT.mkdir(parents=True)
    (OUT / 'snapshot.json').write_text(json.dumps(snapshot, ensure_ascii=False, indent=2, default=str)+'\n', encoding='utf8')
    files = ('snapshot.json','000_preflight.sql','001_apply.sql','002_rollback.sql','003_verify.sql')
    for name, mode in zip(files[1:], ('preflight','apply','rollback','verify')):
        (OUT/name).write_text(sql(mode), encoding='utf8')
    (OUT/'manifest.json').write_text(json.dumps({'files': {n: hashlib.sha256((OUT/n).read_bytes()).hexdigest() for n in files}}, indent=2)+'\n', encoding='utf8')
    print('Prepared metadata-only correction for 24 orders')

if __name__ == '__main__':
    main()
