"""Конвертирует карту «семейств» функций сайта (zenair/wp-content/themes/zen/
inc/feature-families-data.php) в JSON для синка каталога: ключ плитки
конструктора -> ID терминов WooCommerce (pa_attr_functions). По ID, а не по
названиям: названия в карте и в REST расходятся типографикой (тире, запятые,
&amp;), а ID у обоих одни и те же.

Запуск (из корня репозитория):
    python apps/api/scripts/convert-feature-families.py <путь к feature-families-data.php>

Плитки и исключения (ex) — зеркало zenair_constructor_feature_defs() из
inc/ac-constructor.php сайта: ID терминов семейства, которые плиткой не
считаются. Атрибутные плитки (Wi-Fi, инвертор) тут не участвуют — они берутся
из pa_wi_fi / pa_inverter. Меняется карта на сайте — прогнать скрипт заново.
"""
import json
import re
import sys
from pathlib import Path

# ключ плитки -> (семейство, исключённые ID терминов)
TILES = {
    'ion': ('ion', []),
    'selfclean': ('selfclean', []),
    'uv': ('uv', []),
    'filter': ('filter', [1094]),
    'quiet': ('quiet', []),
    'turbo': ('turbo', []),
    'timer': ('timer', []),
    'dehum': ('dehum', [254]),
    'sensor': ('sensor', [418, 702, 699, 883]),
    'freshair': ('freshair', [909]),
    'restart': ('restart', []),
    'standby8': ('standby8', []),
    'anticorr': ('anticorr', []),
    'ifeel': ('ifeel', []),
}

BS = chr(92)  # обратный слеш: PHP экранирует апостроф внутри названия
src = Path(sys.argv[1]).read_text(encoding='utf-8')

families = {}
current = None
for line in src.splitlines():
    m = re.match(r"^    '([a-z0-9_]+)' => \[", line)
    if m:
        current = m.group(1)
        families[current] = {}
        continue
    t = re.match(r"^\s+(\d+) => \['n' => '(.*?)', 'b' =>", line)
    if t and current:
        families[current][int(t.group(1))] = t.group(2).replace(BS + "'", "'")

out = {}
for tile, (family, ex) in TILES.items():
    out[tile] = sorted(tid for tid in families[family] if tid not in ex)

target = Path(__file__).resolve().parent.parent / 'src' / 'products' / 'featureFamilies.json'
target.write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
print({k: len(v) for k, v in out.items()}, '->', target)
