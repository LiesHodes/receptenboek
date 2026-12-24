// Rekenkern: alle berekeningen van het receptenboek, zonder scherm of opslag.
// Dit bestand heeft geen afhankelijkheden en wordt getest in tests/domain.test.mjs.

export const SIZES = ['S', 'M', 'L'];
export const SIZE_LABELS = { S: 'Klein', M: 'Middel', L: 'Groot' };
export const UNITS = ['gram', 'stuks', 'snufje', 'tl', 'el', 'mL'];
export const DEFAULT_PORTIONS = { mode: 'percent', grams: { S: null, M: null, L: null }, pct: { S: 25, L: 10 } };

// ---------- tekst en getallen ----------
export const key = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('nl');

/** Eerste letter een hoofdletter, de rest blijft staan zoals getypt (AH, J. de Boer). */
// Na deze afkortingen begint geen nieuwe zin.
const SHORT = /(^|[\s(])(min|max|ca|bijv|bv|evt|gr|st|nr|incl|excl|temp|resp|d\.w\.z|o\.a|m\.b\.v|i\.p\.v|t\/m|z\.o\.z)\.\s+$/i;
/** Hoofdletter voor een net getypte letter als daar een zin begint; anders dezelfde letter. */
export function sentenceCase(before, letter) {
  const start = (s) => /(^|\n|[.!?]\s+)$/.test(s) && !SHORT.test(s);
  const ij = letter === 'j' && before.endsWith('I') && start(before.slice(0, -1)); // ijs wordt IJs
  return ij || start(before) ? letter.toLocaleUpperCase('nl') : letter;
}
export function tidy(s) {
  const t = String(s ?? '').trim().replace(/\s+/g, ' ');
  if (/^ij/i.test(t)) return `IJ${t.slice(2)}`; // ijs wordt IJs
  return t ? t[0].toLocaleUpperCase('nl') + t.slice(1) : '';
}

/** Leest "12,5", "12.5", "1.250,5" en "1.000" (duizend). Geeft NaN bij ongeldige invoer. */
export function parseNum(v) {
  if (typeof v === 'number') return v;
  let t = String(v ?? '').trim().replace(/[\s\u00a0]/g, '').replace(/\u2212/g, '-');
  if (t.includes(',') && t.includes('.')) t = t.replace(t.lastIndexOf(',') > t.lastIndexOf('.') ? /\./g : /,/g, '');
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  t = t.replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}

const nl = (n, digits) => n.toLocaleString('nl-NL', { maximumFractionDigits: digits, useGrouping: false });

/** Op het scherm altijd hele grammen; de exacte waarde blijft bewaard. */
export function fmtG(n) {
  if (n == null || !Number.isFinite(n)) return '';
  const r = Math.round(n);
  if (r === 0 && n > 0) return '<1';
  return nl(r === 0 ? 0 : r, 0);
}
/** Milliliters heel; stuks, eetlepels, theelepels en snufjes op kwarten. */
export function fmtUnit(n, unit) {
  if (unit === 'mL') return fmtG(n);
  const q = Math.round(Math.abs(n) * 4);
  if (!q) return '<¼';
  const whole = Math.floor(q / 4);
  return `${n < 0 ? '-' : ''}${whole || ''}${['', '¼', '½', '¾'][q % 4]}`;
}
/** Hoeveelheid na omrekenen: gram en mL heel, de rest op kwarten; iets blijft altijd meer dan 0. */
export function roundAmount(n, unit = 'gram') {
  if (!Number.isFinite(n) || n === 0) return n;
  const step = unit === 'gram' || unit === 'mL' ? 1 : 0.25;
  const r = Math.round(Math.abs(n) / step) * step;
  if (r > 0) return Math.sign(n) * r;
  return step === 1 ? Math.sign(n) * Math.max(0.1, Math.round(Math.abs(n) * 10) / 10) : Math.sign(n) * step;
}
export const fmtCount = (n) => nl(Math.round(n * 10) / 10, 1);
/** Voor invoervelden: exacter, zodat openen en opslaan een recept niet verandert. */
export const fmtInput = (n) => (n == null || !Number.isFinite(n) ? '' : nl(Math.round(n * 1000) / 1000, 3));

export function fmtDate(iso) {
  if (!iso) return 'geen datum';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
}
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- versies ----------
/** Versies op datum; bij gelijke datum op moment van aanmaken. Zonder datum achteraan. */
export function sortVersions(versions) {
  return [...versions].sort((a, b) =>
    (a.date || '9999').localeCompare(b.date || '9999') ||
    String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
    a.id.localeCompare(b.id));
}
/** De gemarkeerde beste versie, anders de nieuwste. */
export function bestVersion(recipe, versions) {
  const s = sortVersions(versions);
  return s.find((v) => v.id === recipe.best_version_id) || s[s.length - 1] || null;
}

// ---------- samenstelling ----------
export const sumGrams = (ings) => (ings || []).reduce((t, i) => t + (Number(i.grams) || 0), 0);

/**
 * Voegt basis en recept samen.
 * base: { name, version } of null. De basis wordt geschaald naar version.base_grams.
 */
export function compose(version, base = null, isBase = false) {
  const rows = new Map();
  const add = (ing, column, factor) => {
    const k = key(ing.name);
    if (!rows.has(k)) rows.set(k, { name: ing.name, base: null, recipe: null });
    const r = rows.get(k);
    r[column] = (r[column] ?? 0) + ing.grams * factor;
  };
  if (isBase) {
    version.ingredients.forEach((i) => add(i, 'base', 1));
  } else {
    if (base?.version) {
      const own = sumGrams(base.version.ingredients);
      const target = version.base_grams ?? 1000;
      if (own > 0) base.version.ingredients.forEach((i) => add(i, 'base', target / own));
    }
    version.ingredients.forEach((i) => add(i, 'recipe', 1));
  }
  return totals([...rows.values()], isBase ? null : base?.name ?? null);
}
function totals(rows, baseName) {
  const baseTotal = rows.reduce((t, r) => t + (r.base ?? 0), 0);
  const recipeTotal = rows.reduce((t, r) => t + (r.recipe ?? 0), 0);
  return { rows, baseName, baseTotal, recipeTotal, total: baseTotal + recipeTotal };
}
export const rowSum = (r) => (r.base ?? 0) + (r.recipe ?? 0);
export function scaleComp(c, f) {
  return totals(c.rows.map((r) => ({
    name: r.name,
    base: r.base == null ? null : r.base * f,
    recipe: r.recipe == null ? null : r.recipe * f,
  })), c.baseName);
}

// ---------- porties ----------
/**
 * Gewicht van een portie. Volgorde: eigen maat van het recept, dan vaste maat
 * van het boek, dan percentage van M (M = het recept zoals ingevoerd).
 */
export function portionGrams(size, { portions = null, own = null, total = 0 } = {}) {
  const p = portions || DEFAULT_PORTIONS;
  const pos = (n) => (Number(n) > 0 ? Number(n) : null);
  if (pos(own?.[size])) return pos(own[size]);
  const hasOwn = SIZES.some((s) => pos(own?.[s]));
  if (!hasOwn && p.mode === 'fixed' && pos(p.grams?.[size])) return pos(p.grams[size]);
  const m = pos(own?.M) ?? (!hasOwn && p.mode === 'fixed' ? pos(p.grams?.M) : null) ?? total;
  const factor = size === 'S' ? 1 - (p.pct?.S ?? 25) / 100 : size === 'L' ? 1 + (p.pct?.L ?? 10) / 100 : 1;
  return m * factor;
}
/** Standaardporties van een boek in het kort: vaste gewichten, of het verschil met het recept zelf (M). */
export function portionSummary(portions) {
  const p = portions || DEFAULT_PORTIONS;
  if (p.mode === 'fixed' && Number(p.grams?.M) > 0) return SIZES.map((s) => [s, `${fmtG(portionGrams(s, { portions: p }))} g`]);
  const pct = (n, sign) => (n > 0 ? `${sign}${fmtInput(n)}%` : '100%');
  return [['S', pct(p.pct?.S ?? 25, '-')], ['M', '100%'], ['L', pct(p.pct?.L ?? 10, '+')]];
}
export function portionSource(size, { portions = null, own = null } = {}) {
  const p = portions || DEFAULT_PORTIONS;
  if (Number(own?.[size]) > 0) return 'recept';
  if (SIZES.some((s) => Number(own?.[s]) > 0)) return 'percentage';
  return p.mode === 'fixed' && Number(p.grams?.[size]) > 0 ? 'boek' : 'percentage';
}

// ---------- schalen ----------
/** scale: {mode:'portion',size,count} | {mode:'total',grams} | {mode:'ingredient',name,grams} | {mode:'base',grams} */
export function scaleFactor(comp, scale, portionOpts) {
  let have; let want;
  if (scale.mode === 'portion') {
    have = comp.total;
    want = portionGrams(scale.size, { ...portionOpts, total: comp.total }) * scale.count;
  } else if (scale.mode === 'total') {
    have = comp.total; want = scale.grams;
  } else if (scale.mode === 'ingredient') {
    const row = comp.rows.find((r) => key(r.name) === key(scale.name));
    have = row ? rowSum(row) : 0; want = scale.grams;
  } else {
    have = comp.baseTotal; want = scale.grams;
  }
  return have > 0 && want > 0 ? want / have : null;
}

// ---------- eenheden ----------
/** units: rijen {ingredient, unit, grams} -> Map(key -> [{unit, grams}]) */
export function unitMap(units) {
  const m = new Map();
  for (const u of units) {
    if (!(u.grams > 0)) continue;
    const k = key(u.ingredient);
    if (!m.has(k)) m.set(k, []);
    if (!m.get(k).some((x) => x.unit === u.unit)) m.get(k).push({ unit: u.unit, grams: Number(u.grams) });
  }
  return m;
}
export function conversions(name, grams, map) {
  if (!grams) return '';
  return (map.get(key(name)) || []).map(({ unit, grams: g }) => `${fmtUnit(grams / g, unit)} ${unit}`).join(', ');
}

const fine = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
/** Het ingevoerde aantal van een ingrediënt (bijvoorbeeld 2 stuks). Oudere recepten bewaarden alleen gram. */
export function amountOf(ing, factor) {
  const n = ing.amount;
  if (Number.isFinite(n) && (!factor || Math.abs(n * factor - ing.grams) <= 0.001 * Math.max(1, Math.abs(ing.grams)))) return n;
  return factor > 0 ? fine(ing.grams / factor, 4) : null;
}
/** Past een ingrediënt aan op een nieuw gewicht per eenheid. keep: 'amount' (aantal blijft) of 'grams' (gram blijft). */
export function applyUnit(ing, from, to, keep) {
  const amount = amountOf(ing, from);
  if (amount == null) return ing;
  return keep === 'grams' ? { ...ing, amount: to > 0 ? fine(ing.grams / to, 4) : amount } : { ...ing, amount, grams: fine(amount * to, 6) };
}

// ---------- controle van invoer ----------
/** rows: [{name, grams}] ; negatief mag alleen voor ingrediënten uit de basis. */
export function validateIngredients(rows, baseNames = []) {
  const allowed = new Set(baseNames.map(key));
  const seen = new Set(); const errors = new Map(); let filled = 0;
  rows.forEach((r, i) => {
    const k = key(r.name);
    const empty = !k && (r.raw ?? '') === '';
    if (empty) return;
    filled += 1;
    if (!k) errors.set(i, 'Vul een ingrediënt in.');
    else if (seen.has(k)) errors.set(i, `${r.name} staat er dubbel in.`);
    else if (!Number.isFinite(r.grams)) errors.set(i, 'Vul een geldige hoeveelheid in.');
    else if (r.grams === 0) errors.set(i, 'De hoeveelheid moet meer dan 0 zijn.');
    else if (r.grams < 0 && !allowed.has(k)) errors.set(i, 'Minder dan 0 mag alleen als dit ingrediënt in de basis zit.');
    seen.add(k);
  });
  return { errors, filled };
}

// ---------- filteren ----------
/** items: [{recipe, name, categories, ingredients, rating, base}] ; base is het id van een basisrecept, of 'geen' */
export function filterRecipes(items, { q = '', category = '', ingredient = '', base = '', sort = 'name' } = {}) {
  const nq = key(q);
  const out = items.filter((i) =>
    (!nq || key(i.name).includes(nq)) &&
    (!base || (base === 'geen' ? !i.base && !i.recipe?.is_base : i.base === base || i.recipe?.id === base)) &&
    (!category || i.categories.some((c) => key(c) === key(category))) &&
    (!ingredient || i.ingredients.some((n) => key(n) === key(ingredient))));
  const byName = (a, b) => a.name.localeCompare(b.name, 'nl');
  const dir = { high: -1, low: 1 }[sort];
  return out.sort((a, b) => (dir ? dir * (a.rating - b.rating) : 0) || byName(a, b));
}

/** Unieke waarden, hoofdletterongevoelig, alfabetisch. */
export function uniqueNames(names) {
  const m = new Map();
  for (const n of names) if (key(n) && !m.has(key(n))) m.set(key(n), n);
  return [...m.values()].sort((a, b) => a.localeCompare(b, 'nl'));
}

// ---------- lijst ----------
// Een lijstregel bewaart de samenstelling op 100% plus een factor. Zo stapelen
// afrondingen niet op en blijft elke hoeveelheid terug te rekenen.
export const listComp = (item) => scaleComp(totals(item.rows, item.base_name), item.factor);
export const listPortion = (item) => (item.portion_grams > 0 ? item.portion_grams : totals(item.rows).total);
/** Nieuwe factor na +/-; null als er niets zou overblijven. */
export function adjustList(item, amount, unit, sign) {
  const full = totals(item.rows, item.base_name).total;
  const now = full * item.factor;
  const next = now + sign * amount * (unit === 'portie' ? listPortion(item) : 1);
  return next > 0.05 && full > 0 ? next / full : null;
}
/** Totalen over de hele lijst: per basis een blok, en alle receptingrediënten samen. */
export function listTotals(items) {
  const bases = new Map(); const recipe = new Map(); const all = new Map();
  const add = (m, name, g) => {
    const k = key(name);
    if (!m.has(k)) m.set(k, { name, grams: 0 });
    m.get(k).grams += g;
  };
  for (const item of items) {
    const c = listComp(item);
    for (const r of c.rows) {
      if (r.base != null) {
        const b = item.base_name || item.name;
        if (!bases.has(b)) bases.set(b, new Map());
        add(bases.get(b), r.name, r.base);
      }
      if (r.recipe != null) add(recipe, r.name, r.recipe);
      add(all, r.name, rowSum(r));
    }
  }
  const list = (m) => [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  return { bases: [...bases].map(([name, m]) => ({ name, rows: list(m) })), recipe: list(recipe), all: list(all) };
}

// ---------- export naar klembord ----------
function textTable(headers, rows) {
  const w = headers.map((h, c) => Math.max(h.length, ...rows.map((r) => r[c].length)));
  const line = (r) => r.map((v, c) => (c ? v.padStart(w[c]) : v.padEnd(w[c]))).join('  ').trimEnd();
  return ['```', line(headers), w.map((n) => '-'.repeat(n)).join('  '), ...rows.map(line), '```'];
}
function extras({ oven, steps, notes }) {
  const out = [];
  if (oven) out.push('', oven.includes(':') ? oven : `Oven: ${oven}`); // oudere lijstregels hebben geen kop
  if (steps?.length) out.push('', 'Stappenplan:', ...steps.map((s, i) => `${i + 1}. ${s}`));
  out.push('', 'Notitie:', notes?.trim() || '-');
  return out;
}
export function recipeText({ name, number, count, comp, oven, steps, notes }) {
  const hasBase = comp.baseTotal !== 0 && comp.recipeTotal !== 0;
  const g = (n) => (n == null ? '' : fmtG(n));
  const table = hasBase
    ? textTable(['Ingrediënt', 'Basis', 'Recept', 'Som'], [
      ...comp.rows.map((r) => [r.name, g(r.base), g(r.recipe), g(rowSum(r))]),
      ['Totaal', g(comp.baseTotal), g(comp.recipeTotal), g(comp.total)]])
    : textTable(['Ingrediënt', 'Gram'], [...comp.rows.map((r) => [r.name, g(rowSum(r))]), ['Totaal', g(comp.total)]]);
  return [`*${name}* (versie ${number} / ${count})`, '', ...table, ...extras({ oven, steps, notes })].join('\n');
}
export function listText(items) {
  if (!items.length) return '';
  const t = listTotals(items);
  const block = (title, rows) => {
    const total = rows.reduce((s, r) => s + r.grams, 0);
    return ['', `*${title}*`, ...textTable(['Ingrediënt', 'Gram'],
      [...rows.map((r) => [r.name, fmtG(r.grams)]), ['Totaal', fmtG(total)]])];
  };
  const out = ['*Receptenlijst*', '', ...items.map((i) => `- ${i.name} (versie ${i.number}): ${fmtG(listComp(i).total)} g`)];
  t.bases.forEach((b) => out.push(...block(`Totaal ${b.name}`, b.rows)));
  if (t.recipe.length) out.push(...block('Totaal ingrediënten', t.recipe));
  for (const item of items) {
    const c = listComp(item);
    const rows = c.rows.filter((r) => r.recipe != null).map((r) => ({ name: r.name, grams: r.recipe }));
    if (c.baseTotal) rows.push({ name: item.base_name || 'Basis', grams: c.baseTotal });
    out.push(...block(`${item.name} (versie ${item.number})`, rows), ...extras(item));
  }
  return out.join('\n');
}
// ---------- bereiding (oven of eigen invulling) ----------
/** o: {label, items: [{name, value}]}. Zonder label is het een oven; eerder opgeslagen temp/minutes/text worden regels. */
export const prepLabel = (o) => tidy(o?.label) || 'Oven';
export const isOven = (o) => key(prepLabel(o)) === 'oven';
export function prepItems(o) {
  if (Array.isArray(o?.items)) return o.items.filter((i) => i?.value);
  return [
    o?.temp != null && { name: 'Temperatuur', value: `${fmtInput(o.temp)} °C` },
    o?.minutes && { name: 'Tijd', value: `${fmtInput(o.minutes)} min` },
    o?.text && { name: 'Toelichting', value: o.text },
  ].filter(Boolean);
}
/** Regels waarmee een nieuw recept begint: die van het boek, anders temperatuur en tijd voor de oven. */
export const prepDefaults = (mode, prep = null) => (mode === (prep?.mode || 'oven') && prep?.items?.length ? prep.items : mode === 'oven' ? ['Temperatuur', 'Tijd'] : ['']);
export const prepText = (o) => prepItems(o).map((i) => `${i.name} ${i.value}`).join(', ');
export const prepLine = (o) => (prepText(o) ? `${prepLabel(o)}: ${prepText(o)}` : '');
/** Eén tabel (basis / recept / som) over meerdere samenstellingen heen. */
export function mergeComps(comps) {
  const rows = new Map();
  for (const c of comps) for (const r of c.rows) {
    const k = key(r.name);
    if (!rows.has(k)) rows.set(k, { name: r.name, base: null, recipe: null });
    const t = rows.get(k);
    for (const col of ['base', 'recipe']) if (r[col] != null) t[col] = (t[col] ?? 0) + r[col];
  }
  const sorted = [...rows.values()].sort((a, b) => (a.base == null) - (b.base == null) || a.name.localeCompare(b.name, 'nl'));
  return totals(sorted, null);
}
