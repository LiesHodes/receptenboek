// Leest de Excel-bestanden van de oude app (receptuur_*.xlsx) en back-ups van deze app.
// Een .xlsx is een zip met XML; de browser kan beide zelf uitpakken.
import { key, tidy, sumGrams, DEFAULT_PORTIONS } from './domain.js';
import { newId } from './model.js';

async function unzip(buffer) {
  const v = new DataView(buffer);
  let e = buffer.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e -= 1;
  if (e < 0) throw new Error('Dit is geen geldig Excel-bestand.');
  const files = new Map();
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0; n -= 1) {
    const [method, size, nameLen, extra, comment, local] = [
      v.getUint16(p + 10, true), v.getUint32(p + 20, true), v.getUint16(p + 28, true),
      v.getUint16(p + 30, true), v.getUint16(p + 32, true), v.getUint32(p + 42, true)];
    const name = new TextDecoder().decode(new Uint8Array(buffer, p + 46, nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    files.set(name, { method, data: new Uint8Array(buffer, start, size) });
    p += 46 + nameLen + extra + comment;
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const stream = new Blob([f.data]).stream();
    return new Response(f.method === 8 ? stream.pipeThrough(new DecompressionStream('deflate-raw')) : stream).text();
  };
}
const xml = (t) => new DOMParser().parseFromString(t, 'application/xml');
const tags = (node, name) => [...node.getElementsByTagNameNS('*', name)];

/** Geeft Map(bladnaam -> rijen als objecten met de kolomkop als sleutel). */
export async function readXlsx(buffer) {
  const read = await unzip(buffer);
  const strings = tags(xml(await read('xl/sharedStrings.xml') || '<x/>'), 'si')
    .map((si) => tags(si, 't').map((t) => t.textContent).join(''));
  const rels = new Map(tags(xml(await read('xl/_rels/workbook.xml.rels')), 'Relationship')
    .map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const sheets = new Map();
  for (const s of tags(xml(await read('xl/workbook.xml')), 'sheet')) {
    const rid = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const target = rels.get(rid);
    const doc = xml(await read(target.startsWith('/') ? target.slice(1) : `xl/${target}`));
    const table = tags(doc, 'row').map((row) => {
      const cells = [];
      for (const c of tags(row, 'c')) {
        const col = [...c.getAttribute('r').replace(/\d/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const raw = tags(c, 'v')[0]?.textContent;
        const t = c.getAttribute('t');
        if (t === 's') cells[col] = strings[Number(raw)];
        else if (t === 'inlineStr') cells[col] = tags(c, 't').map((x) => x.textContent).join('');
        else if (t === 'b') cells[col] = raw === '1';
        else if (raw != null && t !== 'e') cells[col] = t === 'str' || t === 'd' ? raw : Number(raw);
      }
      return cells;
    }).filter((r) => r.length);
    const head = (table.shift() || []).map((h) => String(h ?? '').trim());
    sheets.set(s.getAttribute('name'), table.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? null]))));
  }
  return sheets;
}

function isoDate(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const s = String(v).trim();
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const eu = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  return eu ? `${eu[3]}-${eu[2].padStart(2, '0')}-${eu[1].padStart(2, '0')}` : null;
}
const truthy = (v) => v === true || v === 1 || ['1', 'true', 'waar', 'ja', 'yes', 'x'].includes(key(v));

/** "1. ... 2. ..." in een notitie wordt een los stappenplan; de rest blijft notitie. */
export function splitSteps(note) {
  const found = []; const re = /(^|\s)(\d+)\.\s+/g; let m; let next = 1;
  while ((m = re.exec(note))) {
    if (Number(m[2]) !== next) continue;
    found.push({ start: m.index, from: re.lastIndex }); next += 1;
  }
  if (found.length < 2) return { steps: [], notes: note.trim() };
  const steps = []; let rest = note.slice(0, found[0].start);
  found.forEach((f, i) => {
    let text = note.slice(f.from, found[i + 1]?.start ?? note.length);
    const nl = i === found.length - 1 ? text.indexOf('\n') : -1;
    if (nl >= 0) { rest += `\n${text.slice(nl)}`; text = text.slice(0, nl); }
    steps.push(text.trim());
  });
  return { steps, notes: rest.replace(/\s*\n\s*/g, '\n').trim() };
}
/** Alleen als er precies één oventemperatuur in de tekst staat; de notitie zelf blijft ongewijzigd. */
export function findOven(note) {
  if (!/oven|bak /i.test(note)) return null;
  const temps = [...note.matchAll(/(\d{3})\s*(?:graden|°\s?c)/gi)].map((m) => Number(m[1])).filter((t) => t <= 300);
  return temps.length === 1 ? { temp: temps[0], minutes: null } : null;
}

const META = new Set(['naam', 'id', 'beste versie', 'beoordeling', 'datum', 'basis', 'categorie', 'opmerkingen', 'portie grootte', 'totaal', '']);

/** Zet de bladen van één oud bestand om naar rijen voor deze app. */
export function convertWorkbook(sheets, fileName) {
  const main = sheets.get('receptuur');
  if (!main) throw new Error('In dit bestand staat geen blad "receptuur".');
  const baseRows = sheets.get('basis') || [];
  const title = fileName.replace(/\.xlsx$/i, '').replace(/^.*receptuur[_ -]*/i, '').trim() || 'Receptenboek';
  const useBase = sheets.has('basis');
  const book = {
    id: newId(), owner: '', name: useBase && key(title) === 'ijs' ? 'IJs' : tidy(title), description: '', info: '', use_base: useBase,
    color: { ijs: 'bes', brood: 'klei', patisserie: 'mosterd' }[key(title)] || 'petrol', categories: [], archived_at: null, created_at: new Date().toISOString(),
    portions: useBase ? { ...DEFAULT_PORTIONS, mode: 'fixed', grams: { S: 750, M: 1000, L: 1100 } } : structuredClone(DEFAULT_PORTIONS),
  };
  const out = { books: [book], recipes: [], recipe_versions: [], units: [], warnings: [] };
  const baseIds = new Map();
  const start = Date.now();

  const convert = (rows, isBase) => {
    const byName = new Map();
    for (const r of rows) if (key(r.naam)) byName.set(key(r.naam), [...(byName.get(key(r.naam)) || []), r]);
    for (const group of byName.values()) {
      const recipe = {
        id: newId(), owner: '', book_id: book.id, name: tidy(group[0].naam), is_base: isBase, best_version_id: null, archived_at: null,
        created_at: book.created_at, categories: [...new Set(group.flatMap((r) => String(r.categorie ?? '').split(',').map(tidy)).filter(Boolean))],
      };
      if (isBase) baseIds.set(key(recipe.name), recipe.id);
      group.sort((a, b) => Number(a.id) - Number(b.id)).forEach((r, i) => {
        const merged = new Map();
        for (const [col, value] of Object.entries(r)) {
          if (META.has(key(col)) || value == null || value === '' || !Number.isFinite(Number(value)) || Number(value) === 0) continue;
          const old = merged.get(key(col));
          merged.set(key(col), { name: old?.name || tidy(col), grams: (old?.grams || 0) + Number(value) });
        }
        const ingredients = [...merged.values()];
        const note = String(r.opmerkingen ?? '');
        const baseName = key(r.basis);
        const uses = !isBase && baseName && baseName !== 'nee';
        const baseId = uses ? baseIds.get(baseName) || null : null;
        if (uses && !baseId) out.warnings.push(`${recipe.name}: basis "${r.basis}" bestaat niet in het bestand.`);
        const size = Number(r['portie grootte']) || 0;
        const version = {
          id: newId(), owner: '', recipe_id: recipe.id, date: isoDate(r.datum), base_recipe_id: baseId, base_grams: baseId ? 1000 : null,
          ingredients, ...splitSteps(note), oven: findOven(note),
          // Bij recepten met een basis telde de oude app de basis niet mee; die waarde is dus onbruikbaar.
          portions: !baseId && !isBase && size > 0 && Math.abs(size - sumGrams(ingredients)) > 1 ? { S: null, M: size, L: null } : null,
          rating: Math.min(5, Math.max(0, Number(r.beoordeling) || 0)),
          created_at: new Date(start + i * 1000).toISOString(),
        };
        if (!ingredients.length) out.warnings.push(`${recipe.name} versie ${r.id} heeft geen ingrediënten.`);
        if (truthy(r['beste versie'])) recipe.best_version_id = version.id;
        out.recipe_versions.push(version);
      });
      out.recipes.push(recipe);
    }
  };
  convert(baseRows, true);
  convert(main, false);
  for (const u of sheets.get('eenheden') || []) {
    const [ingredient, unit, grams] = [u['Ingrediënt'] ?? u.ingredient, u.Eenheid ?? u.eenheid, Number(u['Gram per eenheid'] ?? u.gram_per_eenheid)];
    if (key(ingredient) && key(unit) && grams > 0) out.units.push({ id: newId(), owner: '', ingredient: tidy(ingredient), unit: key(unit) === 'et' ? 'el' : unit, grams });
  }
  return out;
}

export async function readFile(file) {
  if (/\.xlsx$/i.test(file.name)) return convertWorkbook(await readXlsx(await file.arrayBuffer()), file.name);
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('Kies een Excel-bestand (.xlsx) of een back-up (.json) van deze app.'); }
  if (data.app !== 'receptenboek' || data.format !== 1) throw new Error('Dit is geen back-up van deze app.');
  return { books: data.books, recipes: data.recipes, recipe_versions: data.recipe_versions, units: data.units || [], warnings: [] };
}
