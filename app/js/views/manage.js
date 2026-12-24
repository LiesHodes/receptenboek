// Categorieën, archief, eenheden en back-up.
import { h, button, iconButton, menuButton, field, input, number, suffix, select, help, empty, go, fill, formDialog, confirm, attempt, toast, icon } from '../ui.js';
import { key, tidy, UNITS, fmtInput, parseNum } from '../domain.js';
import * as model from '../model.js';
import * as store from '../store.js';
import { removeBook, removeRecipe, askUnit } from './shared.js';

const redraw = () => dispatchEvent(new Event('hertekenen'));

// ---------- categorieën ----------
let catBook = ''; const openCats = new Set();
export function categoriesView(bookId) {
  const books = model.books();
  const title = 'Categorieën';
  if (!books.length) return { title, nav: 'categorieen', body: empty('tag', 'Nog geen categorieën', 'Maak eerst een receptenboek aan.', button('Naar receptenboeken', () => go('boeken'), { kind: 'primary' })) };
  if (bookId) catBook = bookId;
  const book = books.find((b) => b.id === catBook) || books[0];
  const recipes = model.allRecipesOf(book.id).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  const cats = model.categoriesOf(book.id);
  const has = (r, c) => (r.categories || []).some((x) => key(x) === key(c));
  const edit = (old) => {
    const name = input({ value: old || '', maxlength: 60 });
    const checked = new Set(old ? recipes.filter((r) => has(r, old)).map((r) => r.id) : []);
    return formDialog(old ? 'Categorie bewerken' : 'Nieuwe categorie', () => [field('Naam', name),
      h('fieldset', { class: 'check-list' }, h('legend', {}, 'Recepten in deze categorie'), recipes.map((r) => h('label', {}, h('input', { type: 'checkbox', checked: checked.has(r.id), onchange: (e) => (e.target.checked ? checked.add(r.id) : checked.delete(r.id)) }), r.name)),
        !recipes.length && h('p', { class: 'hint' }, 'Er staan nog geen recepten in dit boek.'))], { onsubmit: async () => {
      const next = tidy(name.value).replace(/,/g, '');
      if (!next) throw new Error('Vul een naam in.');
      if (cats.some((c) => key(c) === key(next) && key(c) !== key(old))) throw new Error('Deze categorie bestaat al.');
      const changes = new Map();
      for (const r of recipes) {
        const rest = (r.categories || []).filter((c) => !old || key(c) !== key(old));
        const result = checked.has(r.id) ? [...rest, next] : rest;
        if (result.join('|') !== (r.categories || []).join('|')) changes.set(r.id, result);
      }
      await model.setCategories(book, changes, [...cats.filter((c) => !old || key(c) !== key(old)), next]);
      toast('De categorie is opgeslagen.');
    } });
  };
  const remove = async (c) => {
    if (!(await confirm(`Categorie ${c} verwijderen`, 'De recepten zelf blijven bestaan.', 'Verwijderen', true))) return;
    const changes = new Map(recipes.filter((r) => has(r, c)).map((r) => [r.id, r.categories.filter((x) => key(x) !== key(c))]));
    attempt(() => model.setCategories(book, changes, cats.filter((x) => x !== c)), 'De categorie is verwijderd.');
  };
  return { title, nav: 'categorieen', actions: [help(title, 'Met categorieën groepeer je recepten binnen een boek. Tik op een categorie om de recepten te zien. In het boek kun je erop filteren.', 'Een recept mag in meer dan één categorie staan.'), iconButton('plus', 'Nieuwe categorie', () => edit(null))],
    body: h('div', { class: 'narrow stack' }, field('Receptenboek', select(books.map((b) => [b.id, b.name]), book.id, (v) => { catBook = v; go('categorieen'); redraw(); })),
      cats.length ? h('div', { class: 'panel rows' }, cats.map((c) => {
        const list = recipes.filter((r) => has(r, c)); const id = `${book.id}|${key(c)}`;
        const inner = h('div', { class: 'cat-recipes', hidden: !openCats.has(id) }, list.map((r) => (r.archived_at ? h('p', { class: 'hint' }, `${r.name} (gearchiveerd)`) : h('a', { href: `#/boek/${book.id}/${r.id}` }, r.name))),
          !list.length && h('p', { class: 'hint' }, 'Nog geen recepten. Voeg ze toe met het potlood.'));
        const head = h('button', { type: 'button', class: 'cat-toggle', 'aria-expanded': String(openCats.has(id)), onclick: () => {
          const open = !openCats.has(id); if (open) openCats.add(id); else openCats.delete(id);
          inner.hidden = !open; head.setAttribute('aria-expanded', String(open));
        } }, icon('down'), h('span', {}, h('strong', {}, c), h('small', {}, `${list.length} ${list.length === 1 ? 'recept' : 'recepten'}`)));
        return h('div', { class: 'cat' }, h('div', { class: 'line' }, head, iconButton('edit', `${c} bewerken`, () => edit(c)), iconButton('trash', `${c} verwijderen`, () => remove(c))), inner);
      }))
        : h('p', { class: 'hint' }, 'Dit boek heeft nog geen categorieën.'),
      button('Nieuwe categorie', () => edit(null), { ico: 'plus' })) };
}

// ---------- archief ----------
export function archiveView() {
  const books = model.books({ archived: true });
  const recipes = store.all('recipes').filter((r) => model.isMine(r) && r.archived_at && !store.get('books', r.book_id)?.archived_at).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  const actions = [help('Archief', 'Hier staan boeken en recepten die je hebt opgeborgen. Terugzetten kan altijd.', 'Definitief verwijderen kun je niet ongedaan maken.')];
  if (!books.length && !recipes.length) return { title: 'Archief', nav: 'archief', actions, body: empty('archive', 'Het archief is leeg', 'Boeken en recepten die je archiveert vind je hier terug.') };
  const row = (table, x, sub, remove) => h('div', { class: 'line' }, h('span', {}, h('strong', {}, x.name), h('small', {}, sub)),
    menuButton(`Opties voor ${x.name}`, () => [{ ico: 'restore', label: 'Terugzetten', run: () => attempt(() => model.restore(table, x), `${x.name} is teruggezet.`) }, { ico: 'trash', label: 'Definitief verwijderen', danger: true, run: remove }]));
  return { title: 'Archief', nav: 'archief', actions, body: h('div', { class: 'narrow stack' },
    books.length > 0 && [h('h2', { class: 'section' }, 'Receptenboeken'), h('div', { class: 'panel rows' }, books.map((b) => row('books', b, `${model.allRecipesOf(b.id).length} recepten`, () => removeBook(b))))],
    recipes.length > 0 && [h('h2', { class: 'section' }, 'Recepten'), h('div', { class: 'panel rows' }, recipes.map((r) => row('recipes', r, store.get('books', r.book_id)?.name || '', () => removeRecipe(r))))]) };
}

// ---------- eenheden ----------
/** Voor een eenheid verdwijnt: het ingevoerde aantal vastleggen, zodat recepten het blijven weten. */
const remember = (u) => ({ ingredient: u.ingredient, unit: u.unit, from: u.grams, to: u.grams, keep: 'grams' });
export function unitsView() {
  const units = model.myUnits().sort((a, b) => a.ingredient.localeCompare(b.ingredient, 'nl') || a.unit.localeCompare(b.unit));
  const edit = (u) => {
    const name = input({ value: u?.ingredient || '', list: 'ing-lijst', maxlength: 120 });
    const unit = select(UNITS.filter((x) => x !== 'gram'), u?.unit || 'el'); const grams = number({ value: fmtInput(u?.grams) });
    return formDialog(u ? 'Eenheid bewerken' : 'Nieuwe eenheid', () => [h('datalist', { id: 'ing-lijst' }, model.ingredientNames().map((n) => h('option', { value: n }))),
      field('Ingrediënt', name), field('Eenheid', unit), field('Gewicht van 1 eenheid', suffix(grams, 'g'))], { onsubmit: async () => {
      const row = { ingredient: tidy(name.value), unit: unit.value, grams: parseNum(grams.value) };
      if (!row.ingredient) throw new Error('Vul een ingrediënt in.');
      if (!(row.grams > 0)) throw new Error('Vul een gewicht boven 0 in.');
      if (units.some((x) => x.id !== u?.id && x.unit === row.unit && key(x.ingredient) === key(row.ingredient))) throw new Error('Deze omrekening bestaat al.');
      const same = u && u.unit === row.unit && key(u.ingredient) === key(row.ingredient);
      const change = { ...row, from: same ? u.grams : null, to: row.grams };
      change.keep = await askUnit(change);
      if (!change.keep) throw new Error('Nog niet opgeslagen. Kies wat gelijk moet blijven.');
      const ops = [{ table: 'units', row: { ...(u || { id: model.newId(), owner: store.me() }), ...row } },
        ...model.unitVersionOps([...(u && !same ? [remember(u)] : []), change])];
      if (change.keep !== 'none') toast('De eenheid en de recepten zijn bijgewerkt.');
      await store.write(ops);
    } });
  };
  return { title: 'Eenheden', nav: 'eenheden', actions: [help('Eenheden', 'Leg vast hoeveel gram een stuk, eetlepel, theelepel, snufje of milliliter van een ingrediënt weegt.', 'De app toont die omrekening daarna onder het ingrediënt, in al je receptenboeken.', 'Verander je een gewicht, dan vraagt de app of in je recepten het aantal of het gewicht gelijk moet blijven. Recepten die in gram zijn ingevoerd, veranderen niet.'), iconButton('plus', 'Nieuwe eenheid', () => edit(null))],
    body: h('div', { class: 'narrow stack' }, units.length ? h('div', { class: 'panel rows' }, units.map((u) => h('div', { class: 'line' }, h('span', {}, h('strong', {}, u.ingredient), h('small', {}, `1 ${u.unit} = ${fmtInput(u.grams)} g`)), iconButton('edit', 'Bewerken', () => edit(u)),
      iconButton('trash', 'Verwijderen', async () => { await store.write([...model.unitVersionOps([remember(u)]), { table: 'units', id: u.id }]); toast('De omrekening is verwijderd.', { action: 'Ongedaan maken', onaction: () => model.put('units', u) }); }))))
      : h('p', { class: 'hint' }, 'Nog geen omrekeningen. Je kunt ze hier toevoegen, of tijdens het invoeren van een recept.'), button('Nieuwe eenheid', () => edit(null), { ico: 'plus' })) };
}

// ---------- back-up ----------
async function readBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('Kies een back-up (.json) die je met deze app hebt gemaakt.'); }
  if (data.app !== 'receptenboek' || data.format !== 1) throw new Error('Dit is geen back-up van deze app.');
  return { books: data.books, recipes: data.recipes, recipe_versions: data.recipe_versions, units: data.units || [] };
}
export function dataView() {
  const result = h('div', { class: 'stack' });
  const pick = async (files) => {
    fill(result);
    for (const file of files) {
      try {
        const data = await readBackup(file);
        const names = data.books.map((b) => b.name).join(', ');
        const box = h('div', { class: 'panel' }, h('h3', {}, names || file.name), h('p', {}, `Gevonden: ${[[data.recipes.filter((r) => !r.is_base).length, 'recept', 'recepten'], [data.recipes.filter((r) => r.is_base).length, 'basisrecept', 'basisrecepten'], [data.recipe_versions.length, 'versie', 'versies'], [data.units.length, 'eenheid', 'eenheden']].filter(([n]) => n).map(([n, one, more]) => `${n} ${n === 1 ? one : more}`).join(', ')}.`),
          data.books.some((b) => model.books().some((x) => key(x.name) === key(b.name))) && h('p', { class: 'hint' }, 'Je hebt al een boek met deze naam. De back-up komt ernaast te staan; er wordt niets overschreven.'),
          button('Terugzetten', async (e) => {
            e.currentTarget.disabled = true;
            const r = await attempt(() => model.cloneIn(data));
            if (r) fill(box, h('p', { class: 'done' }, icon('check'), `${names} is teruggezet.`), button('Openen', () => go(r.bookId && data.books.length === 1 ? `boek/${r.bookId}` : 'boeken'), { kind: 'small' }));
          }, { kind: 'primary' }));
        result.append(box);
      } catch (e) { result.append(h('div', { class: 'panel' }, h('h3', {}, file.name), h('p', { class: 'error-text' }, e.message))); }
    }
  };
  const exportAll = async () => {
    const file = new File([JSON.stringify(model.backup(), null, 1)], `receptenboek-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const fileInput = h('input', { type: 'file', multiple: true, accept: '.json,application/json', onchange: async (e) => { await pick([...e.target.files]); e.target.value = ''; } });
  return { title: 'Back-up', nav: 'gegevens', live: false, body: h('div', { class: 'narrow stack' },
    h('section', { class: 'panel' }, h('h3', {}, 'Back-up'), h('p', {}, 'Bewaart al je receptenboeken, recepten en eenheden in één bestand. Maak er af en toe een.'), button('Back-up maken', exportAll, { ico: 'archive', kind: 'primary' })),
    h('section', { class: 'panel' }, h('h3', {}, 'Back-up terugzetten'), h('p', {}, 'Kies een eerdere back-up. Je ziet eerst wat erin staat; er wordt niets overschreven.'), h('label', { class: 'btn file' }, icon('transfer'), h('span', {}, 'Bestand kiezen'), fileInput)), result) };
}
