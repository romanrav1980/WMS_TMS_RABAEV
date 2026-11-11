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
OUT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch88'
MID = '2026-11-11-sns-coordinates-batch88'
BATCH1 = '2026-11-11-sns-coordinates-batch1'
BATCH2 = '2026-11-11-sns-coordinates-batch2'
BATCH3 = '2026-11-11-sns-coordinates-batch3'
BATCH4 = '2026-11-11-sns-coordinates-batch4'
BATCH5 = '2026-11-11-sns-coordinates-batch5'
BATCH6 = '2026-11-11-sns-coordinates-batch6'
CORRECTION = '2026-11-11-sns-5post-gln-correction'
BATCH7 = '2026-11-11-sns-coordinates-batch7'
AUCHAN = '2026-11-11-sns-auchan-gln-correction'
BATCH1_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch1/snapshot.json'
BATCH1_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch1/manifest.json'
BATCH2_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch2/snapshot.json'
BATCH2_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch2/manifest.json'
BATCH3_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch3/snapshot.json'
BATCH3_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch3/manifest.json'
BATCH4_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch4/snapshot.json'
BATCH4_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch4/manifest.json'
BATCH5_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch5/snapshot.json'
BATCH5_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch5/manifest.json'
BATCH6_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch6/snapshot.json'
BATCH6_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch6/manifest.json'
CORRECTION_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_5post_gln_correction/snapshot.json'
CORRECTION_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_5post_gln_correction/manifest.json'
BATCH7_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch7/snapshot.json'
BATCH7_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch7/manifest.json'
AUCHAN_SNAPSHOT = ROOT / 'db/migrations/2026-11-11_sns_auchan_gln_correction/snapshot.json'
AUCHAN_MANIFEST = ROOT / 'db/migrations/2026-11-11_sns_auchan_gln_correction/manifest.json'
OTHER = ROOT / 'SNS График поставок/data/gln_geo_coordinate_other.json'
DOCLINK = ROOT / 'tmp/sns-doclink-gln-10038.html'
METRO = ROOT / 'SNS График поставок/data/sns_metro_liquimoly_verified.json'
METRO_SOURCE = ROOT / 'tmp/sns_metro_liquimoly_source.json'
V1 = '2026-11-11-sns-confirmed-coordinates-v1'
V2 = '2026-11-11-sns-confirmed-coordinates-v2'
RUNTIME = base.SOURCE
ADDRESS_EVIDENCE = next(ROOT.glob('SNS*/data/gln_geo_existing_address_coordinates.json'))
PRIOR_NEW = (15, 9, 10, 11, 12, 13, 14, 16, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 42, 39, 40, 41, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85)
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

# Independent address-and-GLN mappings checked against the 5Post PDF.
EXACT = {
 '4606038198762': ('61.737184','34.439566',34,'185012,Карелия Респ,Петрозаводск г,Южный проезд,д.21'),
 '4606038303586': ('53.178784','34.219488',33,'241521,Брянская обл,Добрунь д,Шоссейная ул,10'),
 '4606038267161': ('54.70418','39.493129',34,'391121,Рязанская обл,Рыбновский р-н,Зеленинские Дворики д,111'),
 '4606038291920': ('57.15338','65.685415',35,'625034,Тюменская обл,Тюмень г,Камчатская ул,194, стр22'),
 '4606038335365': ('61.245654','73.361999',35,'628412,Ханты-Мансийский Автономный округ - Югра,Сургут г,Югорский тракт,13'),
}
SEROV_GLN = '4680555944484'
SEROV_ADDRESS = '620082, Свердловская обл., г. Екатеринбург, Серовский тракт 11км, строение 3а'
SEROV_B2B = 'https://www.b2b-center.ru/market/igrushki-tovary-dlia-detei/tender-3813138/'
SEROV_GLN_SOURCE = 'https://edi-lk.doclink.ru/Pages/Gln.aspx?id=10038'
KRASNODAR_GLN = '4680328204951'
KRASNODAR_ADDRESS = 'г. Краснодар, поселок Дружелюбный, СНТ Юбилейное, ул. Железнодорожная, д. 2'
KRASNODAR_SOURCE = 'https://xn--80ackc2akggkge5a.xn--p1ai/magnit_ot_dmitriy_yuryevich/'


def normalize(value):
    return ' '.join(unicodedata.normalize('NFKC', str(value or '')).casefold().replace('ё', 'е').split())


def main():
    if OUT.exists():
        raise SystemExit('Batch folder exists; never overwrite a frozen snapshot')
    sources = {str(p.relative_to(ROOT)): p.read_bytes() for p in
               (RUNTIME, VERIFIED, RESEARCH, PDF, ORDERS_SOURCE, LOGISTICS_SOURCE, BATCH1_SNAPSHOT, BATCH1_MANIFEST, BATCH2_SNAPSHOT, BATCH2_MANIFEST, BATCH3_SNAPSHOT, BATCH3_MANIFEST, BATCH4_SNAPSHOT, BATCH4_MANIFEST, BATCH5_SNAPSHOT, BATCH5_MANIFEST, BATCH6_SNAPSHOT, BATCH6_MANIFEST, CORRECTION_SNAPSHOT, CORRECTION_MANIFEST, BATCH7_SNAPSHOT, BATCH7_MANIFEST, AUCHAN_SNAPSHOT, AUCHAN_MANIFEST, OTHER, DOCLINK, METRO, METRO_SOURCE,
                ROOT / 'db/migrations/2026-11-11_sns_confirmed_coordinates_v1/snapshot.json')}
    for number in PRIOR_NEW:
        folder = ROOT / f'db/migrations/2026-11-11_sns_coordinates_batch{number}'
        for name in ('snapshot.json', 'manifest.json'):
            path = folder / name
            sources[str(path.relative_to(ROOT))] = path.read_bytes()
    sources[str(ADDRESS_EVIDENCE.relative_to(ROOT))] = ADDRESS_EVIDENCE.read_bytes()
    address_evidence = json.loads(sources[str(ADDRESS_EVIDENCE.relative_to(ROOT))])['addresses']
    pending_folder = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch86'
    pending_blob = (pending_folder / 'snapshot.json').read_bytes()
    pending_manifest = json.loads((pending_folder / 'manifest.json').read_text(encoding='utf8'))
    if hashlib.sha256(pending_blob).hexdigest() != pending_manifest['files']['snapshot.json']:
        raise ValueError('Pending batch86 snapshot integrity mismatch')
    pending_st = {row['st'] for row in json.loads(pending_blob)['rows']}
    sources[str((pending_folder / 'snapshot.json').relative_to(ROOT))] = pending_blob
    sources[str((pending_folder / 'manifest.json').relative_to(ROOT))] = (pending_folder / 'manifest.json').read_bytes()
    folder87 = ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch87'
    blob87 = (folder87 / 'snapshot.json').read_bytes()
    manifest87 = json.loads((folder87 / 'manifest.json').read_text(encoding='utf8'))
    if hashlib.sha256(blob87).hexdigest() != manifest87['files']['snapshot.json']:
        raise ValueError('Pending batch87 snapshot integrity mismatch')
    pending_st.update(row['st'] for row in json.loads(blob87)['rows'])
    sources[str((folder87 / 'snapshot.json').relative_to(ROOT))] = blob87
    sources[str((folder87 / 'manifest.json').relative_to(ROOT))] = (folder87 / 'manifest.json').read_bytes()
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
    batch4 = json.loads(sources[str(BATCH4_SNAPSHOT.relative_to(ROOT))])
    batch4_manifest = json.loads(sources[str(BATCH4_MANIFEST.relative_to(ROOT))])
    if hashlib.sha256(sources[str(BATCH4_SNAPSHOT.relative_to(ROOT))]).hexdigest() != batch4_manifest['files']['snapshot.json']:
        raise ValueError('Batch4 snapshot integrity mismatch')
    other = json.loads(sources[str(OTHER.relative_to(ROOT))])
    doclink_html = sources[str(DOCLINK.relative_to(ROOT))].decode('utf8')
    row = re.search(r'<tr[^>]*>\s*<td>4680555944484</td>(.*?)</tr>', doclink_html, re.I | re.S)
    if not row or not all(part in normalize(row.group(1)) for part in ('екатеринбург', 'серовский тракт 11', '3а')):
        raise ValueError('Serov GLN source address not confirmed')
    batch5 = json.loads(sources[str(BATCH5_SNAPSHOT.relative_to(ROOT))])
    batch5_manifest = json.loads(sources[str(BATCH5_MANIFEST.relative_to(ROOT))])
    if hashlib.sha256(sources[str(BATCH5_SNAPSHOT.relative_to(ROOT))]).hexdigest() != batch5_manifest['files']['snapshot.json']:
        raise ValueError('Batch5 snapshot integrity mismatch')
    batch6 = json.loads(sources[str(BATCH6_SNAPSHOT.relative_to(ROOT))])
    batch6_manifest = json.loads(sources[str(BATCH6_MANIFEST.relative_to(ROOT))])
    if hashlib.sha256(sources[str(BATCH6_SNAPSHOT.relative_to(ROOT))]).hexdigest() != batch6_manifest['files']['snapshot.json']:
        raise ValueError('Batch6 snapshot integrity mismatch')
    correction = json.loads(sources[str(CORRECTION_SNAPSHOT.relative_to(ROOT))])
    correction_manifest = json.loads(sources[str(CORRECTION_MANIFEST.relative_to(ROOT))])
    if hashlib.sha256(sources[str(CORRECTION_SNAPSHOT.relative_to(ROOT))]).hexdigest() != correction_manifest['files']['snapshot.json']:
        raise ValueError('Correction snapshot integrity mismatch')
    protected_map = {r['st']:r for r in batch1['rows'] + batch2['rows'] + batch3['rows'] + batch4['rows'] + batch5['rows'] + batch6['rows']}
    for r in correction['rows']:
        if r['st'] in protected_map and protected_map[r['st']]['addr'] != r['addr']:
            raise ValueError('Correction address conflicts with previous snapshot')
        protected_map[r['st']] = r
    for snap_path, manifest_path in ((BATCH7_SNAPSHOT, BATCH7_MANIFEST), (AUCHAN_SNAPSHOT, AUCHAN_MANIFEST)):
        snapshot_bytes = sources[str(snap_path.relative_to(ROOT))]
        manifest = json.loads(sources[str(manifest_path.relative_to(ROOT))])
        if hashlib.sha256(snapshot_bytes).hexdigest() != manifest['files']['snapshot.json']:
            raise ValueError('Protected snapshot integrity mismatch: ' + str(snap_path))
        for r in json.loads(snapshot_bytes)['rows']:
            if r['st'] in protected_map and protected_map[r['st']]['addr'] != r['addr']:
                raise ValueError('Protected address conflict: ' + r['st'])
            protected_map[r['st']] = r
    for number in PRIOR_NEW:
        folder = ROOT / f'db/migrations/2026-11-11_sns_coordinates_batch{number}'
        blob = sources[str((folder / 'snapshot.json').relative_to(ROOT))]
        manifest = json.loads(sources[str((folder / 'manifest.json').relative_to(ROOT))])
        if hashlib.sha256(blob).hexdigest() != manifest['files']['snapshot.json']:
            raise ValueError('Protected snapshot checksum mismatch')
        for r in json.loads(blob)['rows']:
            if r['st'] in protected_map or r['addr'] in {x['addr'] for x in protected_map.values()}:
                raise ValueError('Protected batch collision')
            protected_map[r['st']] = r
    folder = ROOT / 'db/migrations/2026-11-11_sns_serov_gln_correction'
    blob = (folder / 'snapshot.json').read_bytes()
    manifest = json.loads((folder / 'manifest.json').read_text(encoding='utf8'))
    if hashlib.sha256(blob).hexdigest() != manifest['files']['snapshot.json']:
        raise ValueError('Serov correction checksum mismatch')
    for path in (folder / 'snapshot.json', folder / 'manifest.json'):
        sources[str(path.relative_to(ROOT))] = path.read_bytes()
    for r in json.loads(blob)['rows']:
        if r['st'] not in protected_map or protected_map[r['st']]['addr'] != r['addr']:
            raise ValueError('Serov correction does not overlay protected snapshot')
        protected_map[r['st']] = r
    protected_rows = list(protected_map.values())
    protected_st = {r['st'] for r in protected_rows}
    protected_addr = {r['addr'] for r in protected_rows}
    if len(protected_st) != 1919 or len(protected_addr) != 1919:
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
        if st in pending_st:
            continue
        if st in protected_st:
            continue
        order = orders.get(st)
        glns = {x for x in (order or {}).get('glns', ()) if x}
        gln = next(iter(glns)) if len(glns) == 1 else ''
        blocked = glns & {'4607043100917'}
        if blocked:
            excluded.append({'st': st, 'gln': ','.join(sorted(blocked)), 'reason': 'Conflicting coordinates; excluded by owner'})
            continue
        lat, lon = base.number(item.get('lat')), base.number(item.get('lon'))
        if gln == SEROV_GLN and lat is None and lon is None:
            candidate = other.get(gln, {})
            lat, lon = base.number(candidate.get('lat')), base.number(candidate.get('lon'))
        if lat is None and lon is None:
            matching = [v for v in address_evidence.values() if st in v.get('order_ids', []) and str(v.get('latitude')) == '59.683212' and str(v.get('longitude')) == '30.629636']
            if len(matching) == 1:
                lat, lon = base.number(matching[0]['latitude']), base.number(matching[0]['longitude'])
        if lat is None or lon is None:
            continue
        if not st.startswith('SNSD-') or not (-90 <= lat <= 90 and -180 <= lon <= 180) or not lat or not lon:
            raise ValueError(f'invalid coordinate or ST: {st}')
        if item.get('gln') and str(item['gln']) != gln:
            excluded.append({'st': st, 'gln': gln, 'reason': 'runtime GLN disagrees with order'})
            continue
        osm = str(item.get('osm') or '')
        evidence = None
        candidates = [v for v in address_evidence.values()
                      if st in v.get('order_ids', [])
                      and base.number(v.get('latitude')) == lat and base.number(v.get('longitude')) == lon
                      and normalize(v.get('address')) == normalize(item.get('address'))]
        if len(candidates) != 1:
            excluded.append({'st': st, 'reason': 'No unique matching geodata record and address'})
            continue
        candidate = candidates[0]
        url = str(candidate.get('source') or '')
        if not url.startswith('https://') or not (candidate.get('verification') or candidate.get('precision')):
            excluded.append({'st': st, 'reason': 'Missing HTTPS source or quality description'})
            continue
        direct_qualities = {'official_rc_point_inside_mapped_warehouse', 'official_rc_point_inside_named_warehouse',
                            'named_retail_location_address_gln_confirmed_gate_unverified', 'mapped_exact_building_gate_unverified'}
        quality = str(candidate.get('location_quality') or 'unclassified_source_match')
        kind = 'runtime_geodata_direct_address' if quality in direct_qualities else 'runtime_geodata_inferred'
        evidence = {'kind': kind, 'url': url, 'gln': '', 'address': candidate.get('address'),
                    'location_quality': quality, 'verification': candidate.get('verification'),
                    'precision': candidate.get('precision'), 'address_equivalence': candidate.get('address_equivalence'),
                    'additional_sources': candidate.get('additional_sources', []),
                    'address_source': candidate.get('address_source'), 'building_source': candidate.get('building_source'), 'alternative_coordinates': candidate.get('alternative_coordinates'), 'alternative_addresses': candidate.get('alternative_addresses'), 'alternatives': candidate.get('alternatives'), 'fivepost_comparison': candidate.get('fivepost_comparison')}
        if evidence is None:
            excluded.append({'st': st, 'gln': gln, 'reason': 'No independently matched OSM object or complete 5Post evidence'})
            continue
        selected[st] = (lat, lon, item, evidence)
    if not selected:
        raise ValueError('No eligible coordinates')
    if len(selected) != 10:
        raise ValueError('Expected ten new orders, got ' + str(len(selected)))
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
        cur.execute('select MIGRATION_ID,STATUS from RRL_SCHEMA_MIGRATIONS where MIGRATION_ID in (:a,:b,:c,:d,:e,:f,:g,:h,:i,:j)', a=MID, b=V1, c=V2, d=BATCH1, e=BATCH2, f=BATCH3, g=BATCH4, h=BATCH5, i=BATCH6, j=CORRECTION)
        ledger = dict(cur.fetchall())
        cur.execute("select MIGRATION_ID,STATUS from RRL_SCHEMA_MIGRATIONS where MIGRATION_ID in (:a,:b)",a=BATCH7,b=AUCHAN)
        ledger.update(dict(cur.fetchall()))
        if MID in ledger or any(ledger.get(x) != 'APPLIED' for x in (BATCH1,BATCH2,BATCH3,BATCH4,BATCH5,BATCH6,CORRECTION,BATCH7,AUCHAN)) or any(ledger.get(x) == 'APPLIED' for x in (V1,V2)):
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
                'selected_address_evidence': {k: v for k, v in address_evidence.items() if any(st in selected for st in v.get('order_ids', []))},
                'selected_metro': {r['evidence']['key']: metro[r['evidence']['key']] for r in rows if r['evidence']['kind']=='metro_liquimoly'},
                'selected_other': {r['evidence']['gln']: other[r['evidence']['gln']] for r in rows if r['evidence']['kind'] in ('serov_b2b','krasnodar_other')},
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
    SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('{BATCH1}','{BATCH2}','{BATCH3}','{BATCH4}','{BATCH5}','{BATCH6}','{CORRECTION}','{BATCH7}','{AUCHAN}') AND STATUS='APPLIED';
    IF n<>9 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches and corrections must remain applied'); END IF;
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
            text = text.replace(needle, f"  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('{V1}','{V2}') AND STATUS='APPLIED';\n  IF n<>0 THEN RAISE_APPLICATION_ERROR(-20012,'Prior migration applied; reconcile snapshots'); END IF;\n  SELECT COUNT(*) INTO n FROM RRL_SCHEMA_MIGRATIONS WHERE MIGRATION_ID IN ('{BATCH1}','{BATCH2}','{BATCH3}','{BATCH4}','{BATCH5}','{BATCH6}','{CORRECTION}','{BATCH7}','{AUCHAN}') AND STATUS='APPLIED';\n  IF n<>9 THEN RAISE_APPLICATION_ERROR(-20015,'Previous batches and corrections must remain applied'); END IF;\n" + needle, 1)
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
