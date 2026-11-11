"""Create the dedicated Serov correction from the existing guarded template."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
src = (root / 'scripts/prepare_sns_auchan_gln_correction.py').read_text(encoding='utf8')
src = src.replace('sns_auchan_gln_correction', 'sns_serov_gln_correction').replace('sns-auchan-gln-correction', 'sns-serov-gln-correction')
src = src.replace("POINTS = {'4607043100917': ('55.3478343', '37.8141322', None)}", "POINTS = {'4680555944484': ('56.897469', '60.519429', None)}")
src = src.replace("'2026-11-11-sns-5post-gln-correction']", "'2026-11-11-sns-5post-gln-correction', '2026-11-11-sns-auchan-gln-correction'] + [f'2026-11-11-sns-coordinates-batch{i}' for i in (15, 9, 10, 11, 12, 13, 14, 16)]")
src = src.replace("migration_id='2026-11-11-sns-5post-gln-correction'", "migration_id in ('2026-11-11-sns-5post-gln-correction','2026-11-11-sns-auchan-gln-correction')")
src = src.replace("if n<>8 THEN", "if n<>17 THEN").replace("IF n<>8 THEN", "IF n<>17 THEN")
src = src.replace("if not all(s in address for s in ('домодедово', 'м-4', '48', 'стр')) or 'ашан' not in str(runtime[st].get('receiver','')).casefold():", "if not all(s in address for s in ('серовск', '11', '3а')):")
src = src.replace("if counts != {'4607043100917': 7} or 'SNSD-TOB-01360518' not in selected:", "if counts != {'4680555944484': 14}:")
src = src.replace("'https://www.openstreetmap.org/way/792979402'", "'https://www.openstreetmap.org/way/301874093'").replace("'https://edi-lk.doclink.ru/Pages/Gln.aspx?id=208'", "'https://edi-lk.doclink.ru/Pages/Gln.aspx?id=10038'")
src = src.replace("'confirmation': 'owner-reported geo-agent verification of OSM point and object'", "'kind': 'serov_building_3a_correction', 'confirmation': 'OSM building 3A; old point belongs to building 5; entrance unverified', 'address_source': 'https://base.garant.ru/66933057/', 'old_object': 'https://www.openstreetmap.org/way/573182893'")
needle = "            new_lat, new_lon, page = POINTS[gln]"
src = src.replace(needle, needle + "\n            if base.number(old_lat) != base.number('56.896077') or base.number(old_lon) != base.number('60.522211'):\n                raise ValueError('Unexpected existing coordinate: ' + st)")
src = src.replace("    rows = sorted(found.values(), key=lambda x: x['st'])", "    batch5 = json.loads((ROOT / 'db/migrations/2026-11-11_sns_coordinates_batch5/snapshot.json').read_text(encoding='utf8'))\n    prior = {r['st']: r for r in batch5['rows']}\n    if any(st not in prior or prior[st]['addr'] != row['addr'] or base.number(prior[st]['new_lat']) != row['old_lat'] or base.number(prior[st]['new_lon']) != row['old_lon'] for st, row in found.items()):\n        raise ValueError('Correction does not overlay batch5 exactly')\n    rows = sorted(found.values(), key=lambda x: x['st'])")
target = root / 'scripts/prepare_sns_serov_gln_correction.py'
checker = root / 'scripts/check_sns_serov_gln_correction.py'
if target.exists() or checker.exists():
    raise SystemExit('Correction scripts already exist')
target.write_text(src, encoding='utf8')
checker.write_text((root / 'scripts/check_sns_auchan_gln_correction.py').read_text(encoding='utf8').replace('sns_auchan_gln_correction', 'sns_serov_gln_correction').replace('sns-auchan-gln-correction', 'sns-serov-gln-correction'), encoding='utf8')
