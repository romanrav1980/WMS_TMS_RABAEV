"""Prepare four separately guarded SNS snapshots from verified address evidence."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = ROOT / 'scripts/prepare_sns_coordinate_migration_batch16.py'
CHECKER = ROOT / 'scripts/check_sns_coordinate_batch16.py'
CONFIG = {
    17: ('53.566814', '49.544064', 10, 'magnit_vasilyevka_inferred'),
    18: ('55.2425453', '86.0362003', 11, 'magnit_yagunovo_inferred'),
    19: ('56.097569', '37.344433', 15, 'dixy_severnoe_sheremetyevo'),
    20: ('55.338945', '37.598375', 14, 'krasnoe_beloe_novoselki'),
    21: ('54.999312', '82.578534', 11, 'krasnoe_beloe_tolmachevo_inferred'),
    22: ('53.566814', '49.544064', 10, 'magnit_vasilyevka_inferred'),
    23: ('53.566814', '49.544064', 10, 'magnit_vasilyevka_inferred'),
    24: ('55.2425453', '86.0362003', 11, 'magnit_yagunovo_inferred'),
    25: ('56.097569', '37.344433', 15, 'dixy_severnoe_sheremetyevo'),
    26: ('55.338945', '37.598375', 14, 'krasnoe_beloe_novoselki'),
    27: ('54.999312', '82.578534', 11, 'krasnoe_beloe_tolmachevo_inferred'),
    28: ('56.189542', '44.144009', 22, 'albion_opalikha_inferred'),
    29: ('53.566814', '49.544064', 10, 'magnit_vasilyevka_inferred'),
    30: ('55.2425453', '86.0362003', 11, 'magnit_yagunovo_inferred'),
    31: ('56.097569', '37.344433', 15, 'dixy_severnoe_sheremetyevo'),
    32: ('55.338945', '37.598375', 14, 'krasnoe_beloe_novoselki'),
    33: ('54.999312', '82.578534', 11, 'krasnoe_beloe_tolmachevo_inferred'),
    34: ('56.189542', '44.144009', 22, 'albion_opalikha_inferred'),
    35: ('51.818572', '39.205586', 10, 'x5_aidarovo_5post_gln'),
    36: ('55.240695', '36.66259', 9, 'x5_vorsino_gln'),
    37: ('53.0849153', '50.1544309', 9, 'x5_lopatino_building_inferred'),
    38: ('45.201693', '39.126521', 7, 'fixprice_dinskaya_inferred'),
    39: ('55.14953', '37.581595', 9, 'verny_leshino_inferred'),
    40: ('44.870172', '39.17243', 10, 'x5_kochkin_address_inferred'),
    41: ('54.293974', '48.258319', 13, 'gulliver_ulyanovsk_site_inferred'),
    42: ('57.778842', '41.004266', 10, 'delta_kostroma_site_inferred'),
    43: ('55.000988', '73.164923', 4, 'x5_omsk_conflicting_sources_inferred'),
    44: ('68.847473', '33.135349', 7, 'magnit_kildinstroy_neighbor_site_inferred'),
    45: ('55.856143', '36.801177', 8, 'azbuka_davydovskoe_neighbor_site_inferred'),
    46: ('55.484291', '37.561122', 14, 'x5_elochka_shared_complex_inferred'),
}

def generate(n):
    lat, lon, count, kind = CONFIG[n]
    src = TEMPLATE.read_text(encoding='utf8').replace('batch16', f'batch{n}')
    src = src.replace("RUNTIME = base.SOURCE", "RUNTIME = base.SOURCE\nADDRESS_EVIDENCE = next(ROOT.glob('SNS*/data/gln_geo_existing_address_coordinates.json'))\nPRIOR_NEW = (15, 9, 10, 11, 12, 13, 14, 16)")
    src = src.replace("    runtime = json.loads(sources[str(RUNTIME.relative_to(ROOT))])", """    for number in PRIOR_NEW:
        folder = ROOT / f'db/migrations/2026-11-11_sns_coordinates_batch{number}'
        for name in ('snapshot.json', 'manifest.json'):
            path = folder / name
            sources[str(path.relative_to(ROOT))] = path.read_bytes()
    sources[str(ADDRESS_EVIDENCE.relative_to(ROOT))] = ADDRESS_EVIDENCE.read_bytes()
    address_evidence = json.loads(sources[str(ADDRESS_EVIDENCE.relative_to(ROOT))])['addresses']
    runtime = json.loads(sources[str(RUNTIME.relative_to(ROOT))])""")
    src = src.replace('    protected_rows = list(protected_map.values())', """    for number in PRIOR_NEW:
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
    protected_rows = list(protected_map.values())""")
    src = src.replace('len(protected_st) != 838 or len(protected_addr) != 838', 'len(protected_st) != 924 or len(protected_addr) != 924')
    if n in (37, 38, 39, 40, 41, 42, 43, 44, 45, 46):
        src = src.replace('PRIOR_NEW = (15, 9, 10, 11, 12, 13, 14, 16)', 'PRIOR_NEW = (15, 9, 10, 11, 12, 13, 14, 16, 29, 30, 31, 32, 33, 34, 35, 36)')
        src = src.replace('len(protected_st) != 924 or len(protected_addr) != 924', 'len(protected_st) != 1026 or len(protected_addr) != 1026')
    if n in (39, 40, 41, 42, 43, 44, 45, 46):
        src = src.replace('PRIOR_NEW = (15, 9, 10, 11, 12, 13, 14, 16, 29, 30, 31, 32, 33, 34, 35, 36)', 'PRIOR_NEW = (15, 9, 10, 11, 12, 13, 14, 16, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38)')
        src = src.replace('len(protected_st) != 1026 or len(protected_addr) != 1026', 'len(protected_st) != 1042 or len(protected_addr) != 1042')
    if n in (43, 44, 45, 46):
        src = src.replace('34, 35, 36, 37, 38)', '34, 35, 36, 37, 38, 42)')
        src = src.replace('len(protected_st) != 1042 or len(protected_addr) != 1042', 'len(protected_st) != 1052 or len(protected_addr) != 1052')
    if n in (44, 45, 46):
        src = src.replace('34, 35, 36, 37, 38, 42)', '34, 35, 36, 37, 38, 42, 39, 40, 41, 43)')
        src = src.replace('len(protected_st) != 1052 or len(protected_addr) != 1052', 'len(protected_st) != 1088 or len(protected_addr) != 1088')
    start = src.index('        if (gln == \'4640014341094\'')
    end = src.index('        if evidence is None:', start)
    replacement = f'''        candidates = [v for v in address_evidence.values() if str(v.get('latitude')) == '{lat}' and str(v.get('longitude')) == '{lon}']
        if len(candidates) != 1:
            raise ValueError('Expected unique address evidence')
        candidate = candidates[0]
        if (st in candidate['order_ids'] and normalize(item.get('address')) == normalize(candidate['address'])
            and lat == base.number('{lat}') and lon == base.number('{lon}')
            and len(order['links']) == 1):
            evidence = {{'kind': '{kind}', 'gln': gln, 'url': candidate['source'],
                        'address': candidate['address'], 'verification': candidate.get('verification'),
                        'precision': candidate.get('precision'), 'address_equivalence': candidate.get('address_equivalence'),
                        'address_source': candidate.get('address_source'), 'additional_sources': candidate.get('additional_sources', []),
                        'building_source': candidate.get('building_source')}}
'''
    src = src[:start] + replacement + src[end:]
    src = src.replace('len(selected) != 10', f'len(selected) != {count}').replace('Expected 10 mapped Verny orders', f'Expected {count} mapped address orders')
    if n == 35:
        src = src.replace("and len(order['links']) == 1):", "and gln == '4606038120398' and len(order['links']) == 1):")
        src = src.replace("'building_source': candidate.get('building_source')}", "'building_source': candidate.get('building_source'), 'gln_registry_2018': 'https://redmine.kb99.pro/attachments/1750'}")
    if n == 36:
        src = src.replace("and len(order['links']) == 1):", "and gln == '4606038127588' and len(order['links']) == 1):")
        src = src.replace("'building_source': candidate.get('building_source')}", "'building_source': candidate.get('building_source'), 'gln_registry_2018': 'https://redmine.kb99.pro/attachments/1750'}")
    if n == 38:
        src = src.replace("and len(order['links']) == 1):", "and gln == '4670104505464' and len(order['links']) == 1):")
    if n == 40:
        src = src.replace("and len(order['links']) == 1):", "and gln == '4606038418495' and len(order['links']) == 1):")
    if n == 44:
        src = src.replace("and len(order['links']) == 1):", "and gln == '4680328256158' and len(order['links']) == 1):")
    if n == 45:
        src = src.replace("candidates = [v for v in address_evidence.values() if str(v.get('latitude')) == '55.856143' and str(v.get('longitude')) == '36.801177']", "candidates = [v for v in address_evidence.values() if str(v.get('latitude')) == '55.856143' and str(v.get('longitude')) == '36.801177' and st in v.get('order_ids', [])]\n        if not candidates:\n            continue")
        src = src.replace("and len(order['links']) == 1):", "and gln == '4607160300009' and len(order['links']) == 1):")
    if n == 41:
        src = src.replace("candidates = [v for v in address_evidence.values() if str(v.get('latitude')) == '54.293974' and str(v.get('longitude')) == '48.258319']", "candidates = [v for v in address_evidence.values() if str(v.get('latitude')) == '54.293974' and str(v.get('longitude')) == '48.258319' and st in v.get('order_ids', []) and v.get('gln') == '4630031835010']\n        if not candidates:\n            continue")
        src = src.replace("and len(order['links']) == 1):", "and gln == '4630031835010' and len(order['links']) == 1):")
    if n == 34:
        src = src.replace("    selected, excluded = {}, []", "    logistics_by_link = {}\n    for record in json.loads(LOGISTICS_SOURCE.read_text(encoding='utf8'))['records']:\n        logistics_by_link.setdefault((str(record.get('trip')), str(record.get('operation'))), []).append(record)\n    selected, excluded = {}, []")
        src = src.replace("and len(order['links']) == 1):", "and gln == '4630019193675' and order['links'] and (len(order['links']) == 1 or all(any(normalize(r.get('address')) == normalize(candidate['address']) and str(r.get('recipient_id')) == '1001451603' for r in logistics_by_link.get(link, [])) for link in order['links']))):")
    src = src.replace("'selected_runtime': {r['st']: runtime[r['st']] for r in rows},", "'selected_runtime': {r['st']: runtime[r['st']] for r in rows},\n                'selected_address_evidence': {k: v for k, v in address_evidence.items() if str(v.get('latitude')) == '" + lat + "' and str(v.get('longitude')) == '" + lon + "'},")
    if n == 41:
        src = src.replace("str(v.get('longitude')) == '48.258319'},", "str(v.get('longitude')) == '48.258319' and v.get('gln') == '4630031835010'},")
    out = ROOT / f'scripts/prepare_sns_coordinate_migration_batch{n}.py'
    checker = ROOT / f'scripts/check_sns_coordinate_batch{n}.py'
    if out.exists() or checker.exists():
        raise SystemExit(f'Batch {n} files already exist')
    out.write_text(src, encoding='utf8')
    check = CHECKER.read_text(encoding='utf8').replace('batch16', f'batch{n}')
    check = check.replace("'gln_geo_coordinate_other.json')):", "'gln_geo_coordinate_other.json', 'gln_geo_existing_address_coordinates.json')):")
    check = check.replace("    runtime = source('sns_dispatch_addresses.json')", "    address_evidence = source('gln_geo_existing_address_coordinates.json')['addresses']\n    for key, expected in snapshot['selected_address_evidence'].items():\n        if address_evidence.get(key) != expected:\n            raise RuntimeError('Selected address evidence changed: ' + key)\n    runtime = source('sns_dispatch_addresses.json')")
    check = check.replace("        cur.execute(plsql('000_preflight.sql'))", "        for number in (15, 9, 10, 11, 12, 13, 14, 16):\n            prior = ROOT / f'db/migrations/2026-11-11_sns_coordinates_batch{number}/003_verify.sql'\n            text = prior.read_text(encoding='utf8')\n            cur.execute('DECLARE' + text.split('DECLARE', 1)[1].rsplit('/', 1)[0])\n        cur.execute(plsql('000_preflight.sql'))")
    check = check.replace("        cur.execute(plsql('000_preflight.sql'))", "        correction = ROOT / 'db/migrations/2026-11-11_sns_serov_gln_correction/003_verify.sql'\n        text = correction.read_text(encoding='utf8')\n        cur.execute('DECLARE' + text.split('DECLARE', 1)[1].rsplit('/', 1)[0])\n        cur.execute(plsql('000_preflight.sql'))")
    if n in (37, 38, 39, 40, 41, 42, 43, 44, 45, 46):
        check = check.replace('for number in (15, 9, 10, 11, 12, 13, 14, 16):', 'for number in (15, 9, 10, 11, 12, 13, 14, 16, 29, 30, 31, 32, 33, 34, 35, 36):')
    if n in (39, 40, 41, 42, 43, 44, 45, 46):
        check = check.replace('for number in (15, 9, 10, 11, 12, 13, 14, 16, 29, 30, 31, 32, 33, 34, 35, 36):', 'for number in (15, 9, 10, 11, 12, 13, 14, 16, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38):')
    if n in (43, 44, 45, 46):
        check = check.replace('34, 35, 36, 37, 38):', '34, 35, 36, 37, 38, 42):')
    if n in (44, 45, 46):
        check = check.replace('34, 35, 36, 37, 38, 42):', '34, 35, 36, 37, 38, 42, 39, 40, 41, 43):')
    checker.write_text(check, encoding='utf8')

if __name__ == '__main__':
    for number in CONFIG:
        generate(number)
