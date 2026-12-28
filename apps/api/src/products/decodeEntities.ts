// WooCommerce REST отдаёт текст так, как он лежит в базе магазина, а туда
// HTML-сущности попадают из импорта и редакторов: название вида
// «Cooper&amp;Hunter» доезжает до приложения с видимой «&amp;» (наблюдалось
// на живом каталоге, 2026-12). Декодируем на входе в синк, чтобы в КП и
// интерфейсе имена выглядели как у человека. Без внешних зависимостей:
// замкнутый набор именованных сущностей, встречающихся в товарных данных,
// плюс числовые коды (десятичные и hex) на все случаи.
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  laquo: '«',
  raquo: '»',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  middot: '·',
  deg: '°',
  times: '×',
  plusmn: '±',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  sup2: '²',
  sup3: '³',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
};

// Только полные формы с точкой с запятой: «A & B» и обрезанное «&amp» —
// не сущности, их оставляем как есть.
const ENTITY_PATTERN = /&(?:#x([0-9a-fA-F]+)|#([0-9]+)|([a-zA-Z][a-zA-Z0-9]*));/g;

export function decodeHtmlEntities(input: string): string {
  if (!input.includes('&')) return input;
  let result = input;
  // До двух проходов: в живых данных встречалось двойное экранирование
  // («&amp;lt;» — после первого прохода остаётся «&lt;», второй доводит до «<»).
  for (let pass = 0; pass < 2; pass += 1) {
    const next = result.replace(ENTITY_PATTERN, (match, hex, decimal, name) => {
      const code =
        hex !== undefined
          ? Number.parseInt(hex, 16)
          : decimal !== undefined
            ? Number.parseInt(decimal, 10)
            : Number.NaN;
      if (!Number.isNaN(code)) {
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      return NAMED_ENTITIES[name] ?? match;
    });
    if (next === result) break;
    result = next;
  }
  return result;
}
