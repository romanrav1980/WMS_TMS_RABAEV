"""Prepare v2 from a frozen runtime directory and read-only Oracle snapshot."""
from __future__ import annotations

import hashlib
import json
import os
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

import oracledb
import prepare_sns_coordinate_migration as base
from build_sns_demo_fixture import pick_orders, ORDERS_SOURCE, LOGISTICS_SOURCE
from stock_posting_environment import load_local_oracle_environment

ROOT = base.ROOT
OUT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch4'
MID = '2026-11-11-sns-coordinates-batch4'
BATCH1 = '2026-11-11-sns-coordinates-batch1'
BATCH2 = '2026-11-11-sns-coordinates-batch2'
BATCH3 = '2026-11-11-sns-coordinates-batch3'
BATCH1_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch1/snapshot.json'
BATCH1_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch1/manifest.json'
BATCH2_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch2/snapshot.json'
BATCH2_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch2/manifest.json'
BATCH3_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch3/snapshot.json'
BATCH3_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch3/manifest.json'
METRO = ROOT / 'SNS График поставок/data/sns_metro_liquimoly_verified.json'
METRO_SOURCE = ROOT / 'tmp/sns_metro_liquimoly_source.json'
V1 = '2026-11-11-sns-confirmed-coordinates-v1'
V2 = '2026-11-11-sns-confirmed-coordinates-v2'
RUNTIME = base.SOURCE
VERIFIED = ROOT / 'SNS График поставок/data/gln_geo_5post_verified.json'
RESEARCH = ROOT / 'SNS График поставок/reports/sns_gln_geography_research_202610.json'
PDF = ROOT / 'tmp/sns_5post_regulations.pdf'
PDF_URL = 'https://fivepost.ru/files/public/%D0%A0%D0%B5%D0%B3%D0%BB%D0%B0%D0%BC%D0%B5%D0%BD%D1%82.pdf'

# Transcribed from the official PDF, physical pages 33–35; anchors refer to
# the independently associated SNS delivery address. E.g. postcode differences
# are ignored, but locality, road and house/plot must be supported by the PDF.
FIVEPOST = {
 '4606038071263': ('59.796153','30.40391',34,('шушар','московск','24')),
 '4606038169434': ('56.759567','60.786696',33,('екатеринбург','кольцовск','13/1')),
 '4606038172199': ('58.513015','50.00649',33,('кирово-чепецк','цепели','31')),
 '4606038176883': ('53.089114','46.662125',33,('кузнецк','машиностроител','5')),
 '4606038184499': ('54.760283','56.249296',35,('уфа','гвардейск','57/5')),
 '4606038198762': ('61.737184','34.439566',34,('петрозаводск','южн','21')),
 '4606038204845': ('57.560809','39.862453',35,('ярослав','технологическ','4')),
 '4606038226076': ('55.007308','82.520068',34,('толмач','3307','25')),
 '4606038266850': ('55.79352','52.142187',35,('елабуг','ижевск','8')),
 '4606038278006': ('56.197748','92.978604',33,('шуваевск','енисейск','25','б')),
}


def normalize(value):
    return ' '.join(unicodedata.normalize('NFKC', str(value or '')).casefold().replace('ё', 'е').split())


def main():
    if OUT.exists():
        raise SystemExit('Batch folder exists; never overwrite a frozen snapshot')
    sources = {str(p.relative_to(ROOT)): p.read_bytes() for p in
               (RUNTIME, VERIFIED, RESEARCH, PDF, ORDERS_SOURCE, LOGISTICS_SOURCE, BATCH1_SNAPSHOT, BATCH1_MANIFEST, BATCH2_SNAPSHOT, BATCH2_MANIFEST, BATCH3_SNAPSHOT, BATCH3_MANIFEST, METRO, METRO_SOURCE,
                ROOT / 'db/migrations/2026-11-11_sns_confirmed_coordinates_v1/snapshot.json')}
    runtime = json.loads(sources[str(RUNTIME.relative_to(ROOT))])
    verified = json.loads(sources[str(VERIFIED.relative_to(ROOT))])
    research = {x['gln']: x for x in json.loads(sources[str(RESEARCH.relative_to(ROOT))])}
    batch1 = json.loads(sources[str(BATCH1_SNAPSHOT.relative_to(ROOT))])
    batch1_manifest = json.loads(sources[str(BATCH1_MANIFEST.relative_to(ROOT))])
    if hashlib.sha256(sources[str(BATCH1_SNAPSHOT.relative_to(ROOT))]).hexdigest() != batch1_manifest['files']['snapshot.json']:
        raise ValueError('Batch1 snapshot integrity mismatch')
    batch2 = json.loads(sources[str(BATCH2_SNAPSHOT.relative_to(ROOT))])
    batch2_manifest = json.loads(sources[str(BATCH2_MANIFEST.relative_to(ROOT))])
    if hashlib.sha256(sources[str(BATCH2_SNAPSHOT.relative_to(ROOT))]).hexdigest() != batch2_manifest['files']['snapshot.json']:
        raise ValueError('Batch2 snapshot integrity mismatch')
    batch3 = json.loads(sources[str(BATCH3_SNAPSHOT.relative_to(ROOT))])
    batch3_manifest = json.loads(sources[str(BATCH3_MANIFEST.relative_to(ROOT))])
    if hashlib.sha256(sources[str(BATCH3_SNAPSHOT.relative_to(ROOT))]).hexdigest() != batch3_manifest['files']['snapshot.json']:
        raise ValueError('Batch3 snapshot integrity mismatch')
    protected_rows = batch1['rows'] + batch2['rows'] + batch3['rows']
    protected_st = {r['st'] for r in protected_rows}
    protected_addr = {r['addr'] for r in protected_rows}
    if len(protected_st) != 703 or len(protected_addr) != 703:
        raise ValueError('Unexpected previous snapshots')
    metro = json.loads(sources[str(METRO.relative_to(ROOT))])
    metro_source = json.loads(sources[str(METRO_SOURCE.relative_to(ROOT))])
    metro_by_st = {}
    for key, item in metro.items():
        matches = [p for p in metro_source if p.get('name', '').strip().casefold() == 'metro'
                   and normalize(p.get('address')) == normalize(item['directory_address'])
                   and base.number(p.get('lat')) == base.number(item['lat'])
                   and base.number(p.get('lng')) == base.number(item['lon'])]
        if len(matches) != 1 or item.get('source') != 'https://liquimoly.ru/ajax/map_api.php':
            raise ValueError('Metro partner source mismatch: ' + key)
        for st in item['orders']:
            if st in metro_by_st:
                raise ValueError('Metro order mapped to more than one point: ' + st)
            metro_by_st[st] = (key, item, matches[0])
    orders = {f"SNSD-{r['chain'][:3].upper()}-{r['edi']}": r for r in pick_orders()}
    selected, excluded = {}, []
    for st, item in runtime.items():
        if st in protected_st:
            continue
        lat, lon = base.number(item.get('lat')), base.number(item.get('lon'))
        if lat is None or lon is None:
            continue
        if not st.startswith('SNSD-') or not (-90 <= lat <= 90 and -180 <= lon <= 180) or not lat or not lon:
            raise ValueError(f'invalid coordinate or ST: {st}')
        order = orders.get(st)
        glns = {x for x in (order or {}).get('glns', ()) if x}
        gln = next(iter(glns)) if len(glns) == 1 else ''
        if item.get('gln') and str(item['gln']) != gln:
            excluded.append({'st': st, 'gln': gln, 'reason': 'runtime GLN disagrees with order'})
            continue
        osm = str(item.get('osm') or '')
        evidence = None
        if st in metro_by_st:
            key, metro_item, point = metro_by_st[st]
            if (gln and item.get('gln') == gln and st.endswith('-' + gln)
                and normalize(item.get('address')) == normalize(metro_item['target'])
                and lat == base.number(metro_item['lat']) and lon == base.number(metro_item['lon'])
                and item.get('coordinate_source') == metro_item['source']):
                evidence = {'kind': 'metro_liquimoly', 'gln': gln, 'key': key,
                            'url': metro_item['source'], 'partner_id': point['id'],
                            'partner_address': point['address'], 'target_address': metro_item['target']}
        elif re.fullmatch(r'https://www\.openstreetmap\.org/(?:node|way|relation)/\d+', osm):
            evidence = {'kind': 'osm_object', 'url': osm}
        elif gln in FIVEPOST and gln in verified and gln in research:
            pdf_lat, pdf_lon, page, anchors = FIVEPOST[gln]
            match = research[gln]
            ref = verified[gln]
            address = normalize(item.get('address'))
            searchable_address = normalize(str(item.get('city') or '') + ' ' + str(item.get('address') or ''))
            # Compare GLN, runtime address and research address, PDF coordinate,
            # the verified source, and the report's official 5Post provenance.
            if (all(normalize(a) in searchable_address for a in anchors)
                and address == normalize(match.get('address'))
                and lat == base.number(pdf_lat) == base.number(ref.get('lat')) == base.number(match.get('lat'))
                and lon == base.number(pdf_lon) == base.number(ref.get('lon')) == base.number(match.get('lon'))
                and match.get('status') == 'Координаты объекта из регламента 5Post'
                and PDF_URL in str(match.get('note') or '')
                and PDF_URL in str(item.get('coordinate_source') or '')):
                evidence = {'kind': '5post_pdf', 'gln': gln, 'page': page,
                            'url': PDF_URL, 'address': item.get('address'), 'anchors': anchors}
                if gln == '4606038266850':
                    evidence['address_sources'] = ['https://www.center-logistics.ru/dostavka-v-agrotorg',
                        'https://zakupki.kontur.ru/3546531_4']
        if evidence is None:
            excluded.append({'st': st, 'gln': gln, 'reason': 'No independently matched OSM object or complete 5Post evidence'})
            continue
        selected[st] = (lat, lon, item, evidence)
    if not selected:
        raise ValueError('No eligible coordinates')
    load_local_oracle_environment()
    defaults = json.loads((ROOT / 'config/project.defaults.json').read_text(encoding='utf8'))
    dsn = os.environ.get('WMS_ORACLE_DSN', defaults['local']['oracleDsn'])
    if dsn.lower() != '127.0.0.1:1521/orcl' or os.environ.get('WMS_ORACLE_USER', 'RABAEV').upper() != 'RABAEV':
        raise ValueError('Unexpected Oracle target')
    oracledb.defaults.fetch_decimals = True
    with oracledb.connect(user=os.environ.get('WMS_ORACLE_USER', 'RABAEV'),
                          password=os.environ['WMS_ORACLE_PASSWORD'], dsn=dsn) as c:
        cur = c.cursor()
        cur.execute('SET TRANSACTION READ ONLY')
        cur.execute("select sys_context('USERENV','CURRENT_SCHEMA'),sys_context('USERENV','SERVICE_NAME') from dual")
        schema, service = cur.fetchone()
        if schema != 'RABAEV' or service.lower() != 'orcl':
            raise ValueError('Unexpected schema or service')
        cur.execute('select MIGRATION_ID,STATUS from RRL_SCHEMA_MIGRATIONS where MIGRATION_ID in (:a,:b,:c,:d,:e,:f)', a=MID, b=V1, c=V2, d=BATCH1, e=BATCH2, f=BATCH3)
        ledger = dict(cur.fetchall())
        if MID in ledger or any(ledger.get(x) != 'APPLIED' for x in (BATCH1,BATCH2,BATCH3)) or any(ledger.get(x) == 'APPLIED' for x in (V1,V2)):
            raise ValueError('Batch already recorded or prior batch applied: reconcile before continuing')
        cur.execute("""select p.ST_NUMBER,p.ADDR,a.SHIROTA,a.DOLGOTA,p.TRANSTASK_ID
          from RRL_SBORKA_PALLETS p left join RRL_ADDR a on a.ADDR=p.ADDR where p.ST_NUMBER like 'SNSD-%'""")
        found = {}
        protected_current = {}
        for st, addr, old_lat, old_lon, trip in cur:
            if st in protected_st:
                if st in protected_current:
                    raise ValueError('Protected batch1 ST duplicated: ' + st)
                protected_current[st] = (addr, base.number(old_lat), base.number(old_lon))
            if st not in selected:
                continue
            if st in found or not addr or not addr.startswith('SNSD-'):
                raise ValueError(f'Nonunique ST/address: {st}')
            if addr in protected_addr:
                raise ValueError('Address belongs to applied batch1: ' + st)
            lat, lon, item, evidence = selected[st]
            found[st] = dict(st=st, addr=addr, old_lat=base.number(old_lat), old_lon=base.number(old_lon),
                             new_lat=lat, new_lon=lon, trip=trip, evidence=evidence,
                             address=item.get('address'), source=item.get('source', ''), osm=item.get('osm', ''))
        if set(found) != set(selected):
            raise ValueError('Selected ST is missing or duplicated')
        if len(protected_current) != len(protected_st) or any(
            protected_current[r['st']] != (r['addr'], base.number(r['new_lat']), base.number(r['new_lon']))
            for r in protected_rows
        ):
            raise ValueError('Applied batch1/batch2 coordinates or links changed')
        cur.execute("select ADDR,count(*) from RRL_SBORKA_PALLETS where ADDR like 'SNSD-%' group by ADDR having count(*)<>1")
        shared = {r[0] for r in cur}
        cur.execute("select ADDR,count(*) from RRL_ADDR where ADDR like 'SNSD-%' group by ADDR having count(*)<>1")
        dup = {r[0] for r in cur}
        addresses = {r['addr'] for r in found.values()}
        if addresses & (shared | dup):
            raise ValueError('Address is shared or duplicated')
        cur.execute("select FROM_ADDR,TO_ADDR from RRL_ADDR_DISTANCE_MATRIX where FROM_ADDR like 'SNSD-%' or TO_ADDR like 'SNSD-%'")
        if any(a in addresses or b in addresses for a, b in cur):
            raise ValueError('Selected address has matrix pairs')
    for name, original in sources.items():
        if (ROOT / name).read_bytes() != original:
            raise ValueError(f'Source changed during preparation: {name}')
    rows = sorted(found.values(), key=lambda r: r['st'])
    v1 = json.loads((ROOT / 'db/migrations/2026-11-11_sns_confirmed_coordinates_v1/snapshot.json').read_text(encoding='utf8'))
    before_v1 = {r['st']: r for r in v1['rows']}
    overlap = [r for r in rows if r['st'] in before_v1]
    changed = [r['st'] for r in overlap if r['addr'] != before_v1[r['st']]['addr'] or
               str(r['new_lat']) != str(before_v1[r['st']]['new_lat']) or str(r['new_lon']) != str(before_v1[r['st']]['new_lon'])]
    snapshot = {'migration_id': MID, 'prepared_at_utc': datetime.now(timezone.utc).isoformat(),
                'source_sha256': {k: hashlib.sha256(v).hexdigest() for k,v in sources.items()},
                'count': len(rows), 'excluded': excluded, 'v1_overlap': len(overlap),
                'v1_changed': changed, 'v1_current_ledger_status': ledger.get(V1), 'rows': rows,
                'protected_previous_batches_count': len(protected_st),
                'selected_runtime': {r['st']: runtime[r['st']] for r in rows},
                'selected_metro': {r['evidence']['key']: metro[r['evidence']['key']] for r in rows if r['evidence']['kind']=='metro_liquimoly'},
                'selected_5post_verified': {r['evidence']['gln']: verified[r['evidence']['gln']] for r in rows if r['evidence']['kind']=='5post_pdf'},
                'selected_5post_research': {r['evidence']['gln']: research[r['evidence']['gln']] for r in rows if r['evidence']['kind']=='5post_pdf'}}
    base.MID = MID
    original_payload = base.payload
    def with_trips(data):
        result = original_payload(data)
        for i, row in enumerate(data, 1):
            result += f"\n  v({i}).trip := {base.lit(row['trip'])};"
        return result
    base.payload = with_trips
    def sql(mode):
        text = base.block(rows, mode).replace('new_lon NUMBER);', 'new_lon NUMBER, trip NUMBER);')
        text = text.replace('lat NUMBER; lon NUMBER; dummy VARCHAR2(255);', 'lat NUMBER; lon NUMBER; trip NUMBER; dummy VARCHAR2(255);')
        text = text.replace('SELECT ADDR INTO dummy FROM RRL_SBORKA_PALLETS', 'SELECT ADDR,TRANSTASK_ID INTO dummy,trip FROM RRL_SBORKA_PALLETS')
        if mode == 'apply':
            marker = f"  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='{MID}'\n    AND STATUS='ABSENT';"
            replay = f"""  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID='{MID}' AND STATUS='APPLIED';
  IF n=1 THEN
    SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('{BATCH1}','{BATCH2}','{BATCH3}') AND STATUS='APPLIED';
    IF n<>3 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches must remain applied'); END IF;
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
        if mode in ('preflight', 'apply'):
            needle = "  FOR i IN 1..v.COUNT LOOP\n    IF v(i).st"
            text = text.replace(needle, f"  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('{V1}','{V2}') AND STATUS='APPLIED';\n  IF n<>0 THEN RAISE_APPLICATION_ERROR(-20012,'Prior migration applied; reconcile snapshots'); END IF;\n  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('{BATCH1}','{BATCH2}','{BATCH3}') AND STATUS='APPLIED';\n  IF n<>3 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches must remain applied'); END IF;\n" + needle, 1)
            needle = "    IF dummy IS NULL OR dummy<>v(i).addr THEN RAISE_APPLICATION_ERROR(-20006,'ST address changed'); END IF;"
            text = text.replace(needle, needle + "\n    IF (trip IS NULL AND v(i).trip IS NOT NULL) OR (trip IS NOT NULL AND v(i).trip IS NULL) OR (trip IS NOT NULL AND v(i).trip IS NOT NULL AND trip<>v(i).trip) THEN RAISE_APPLICATION_ERROR(-20013,'Trip assignment changed'); END IF;")
        return text
    OUT.mkdir(parents=True)
    (OUT / 'snapshot.json').write_text(json.dumps(snapshot, ensure_ascii=False, indent=2, default=str)+'\n', encoding='utf8')
    for name, mode in [('000_preflight.sql','preflight'),('001_apply.sql','apply'),('002_rollback.sql','rollback'),('003_verify.sql','verify')]:
        (OUT / name).write_text(sql(mode), encoding='utf8')
    names = ('snapshot.json', '000_preflight.sql', '001_apply.sql', '002_rollback.sql', '003_verify.sql')
    manifest = {'files': {name: hashlib.sha256((OUT / name).read_bytes()).hexdigest() for name in names}}
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2)+'\n', encoding='utf8')
    print(json.dumps({'selected': len(rows), '5post': sum(r['evidence']['kind']=='5post_pdf' for r in rows),
                      'excluded': len(excluded), 'assigned_selected': sum(r['trip'] is not None for r in rows),
                      'v1_overlap': len(overlap), 'v1_changed': len(changed)}, ensure_ascii=False))


if __name__ == '__main__':
    main()




