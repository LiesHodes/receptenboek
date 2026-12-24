// P15: één receptenboek met receptkeuze, porties, tabel, oven, stappenplan en notities.
import { h, button, iconButton, menuButton, go, toast, dialog, field, input, number, suffix, select, segmented, help, stars, empty, icon, fill, copyText, attempt } from '../ui.js';
import { SIZES, SIZE_LABELS, portionGrams, portionSource, scaleFactor, scaleComp, fmtG, fmtInput, fmtDate, parseNum, filterRecipes, uniqueNames, recipeText, prepLabel, prepItems, prepLine, isOven, key } from '../domain.js';
import * as model from '../model.js';
import * as store from '../store.js';
import { ingredientTable, shareDialog, suggestDialog, copyToMine, archiveItem, removeRecipe, note } from './shared.js';

const filters = new Map(); // per boek
const scales = new Map(); // per recept: {version, size, count, advanced}
const filterOf = (id) => { if (!filters.has(id)) filters.set(id, { q: '', category: '', ingredient: '', base: '', sort: 'name' }); return filters.get(id); };
export const setVersion = (recipeId, versionId) => scales.set(recipeId, { size: 'M', count: 1, advanced: null, version: versionId });

/** Basisrecepten van het boek, met ook gearchiveerde die nog gebruikt worden: [[id, naam]]. */
const uniqueBases = (bookId, items) => [...new Set([...model.basesOf(bookId).map((r) => r.id), ...items.map((i) => i.base)])].filter(Boolean)
  .map((id) => [id, store.get('recipes', id)?.name]).filter(([, name]) => name).sort((a, b) => a[1].localeCompare(b[1], 'nl'));
function recipeList(bookId, currentId, onpick) {
  const book = store.get('books', bookId);
  const f = filterOf(bookId);
  const recipes = model.recipesOf(bookId);
  const items = model.filterItems(recipes);
  const out = h('div', { class: 'recipe-list' });
  const active = () => [f.category, f.ingredient, f.base, f.sort !== 'name'].filter(Boolean).length;
  const count = h('span', { class: 'badge' });
  const clear = button('Filters wissen', () => { Object.assign(f, { category: '', ingredient: '', base: '', sort: 'name' }); draw(); }, { kind: 'small', ico: 'close', class: 'btn small clear-filters' });
  const bases = uniqueBases(bookId, items);
  const draw = () => {
    count.hidden = !active(); count.textContent = active(); clear.hidden = !active();
    const shown = filterRecipes(items, f);
    const row = (i) => h('a', { href: `#/boek/${bookId}/${i.recipe.id}`, class: i.recipe.id === currentId ? 'recipe-row current' : 'recipe-row', 'aria-current': i.recipe.id === currentId ? 'page' : null, onclick: () => onpick?.() },
      h('span', { class: 'recipe-name' }, i.name), i.categories.length > 0 && h('small', {}, i.categories.join(', ')), stars(i.rating));
    const normal = shown.filter((i) => !i.recipe.is_base); const baseItems = shown.filter((i) => i.recipe.is_base);
    fill(out, normal.map(row), baseItems.length > 0 && h('h3', { class: 'list-head' }, 'Basisrecepten'), baseItems.map(row),
      !shown.length && h('p', { class: 'hint pad' }, recipes.length ? 'Geen recepten gevonden met deze filters.' : 'Er staan nog geen recepten in dit boek.'));
  };
  draw();
  const openFilters = async () => {
    await dialog('Filteren en sorteren', (close) => [
      field('Categorie', select([['', 'Alle categorieën'], ...model.categoriesOf(bookId)], f.category, (v) => { f.category = v; draw(); })),
      field('Ingrediënt', select([['', 'Alle ingrediënten'], ...uniqueNames(items.flatMap((i) => i.ingredients))], f.ingredient, (v) => { f.ingredient = v; draw(); }), { hint: 'Zoekt in alle versies, ook in de gebruikte basis.' }),
      bases.length > 0 && field('Basisrecept', select([['', 'Alle recepten'], ...bases, ['geen', 'Zonder basis']], f.base, (v) => { f.base = v; draw(); }), { hint: 'De basis van de beste versie telt.' }),
      field('Sorteren', select([['name', 'Op naam'], ['high', 'Score van hoog naar laag'], ['low', 'Score van laag naar hoog']], f.sort, (v) => { f.sort = v; draw(); }), { hint: 'De score van de beste versie telt.' }),
      h('div', { class: 'row end' }, button('Tonen', () => close(), { kind: 'primary' })),
    ]);
  };
  return h('div', { class: 'list-pane' }, h('div', { class: 'search-row' },
    h('div', { class: 'search' }, icon('search'), input({ type: 'search', value: f.q, placeholder: 'Zoek een recept', 'aria-label': 'Zoek een recept', oninput: (e) => { f.q = e.target.value; draw(); } })),
    h('div', { class: 'with-badge' }, iconButton('filter', 'Filteren en sorteren', openFilters), count)),
  !model.isMine(book) && button('Recept voorstellen', () => { onpick?.(); suggestDialog(book); }, { ico: 'plus', class: 'btn suggest' }), clear, out);
}

function advancedDialog(comp, isBase, current) {
  let mode = current?.mode || 'total';
  const amount = number({ value: current ? fmtInput(current.grams) : '' });
  const ing = select(comp.rows.map((r) => r.name), current?.name || comp.rows[0]?.name);
  const box = h('div', { class: 'stack' }); const error = h('p', { class: 'error-text', role: 'alert' });
  const canBase = !isBase && comp.baseTotal > 0;
  return dialog('Geavanceerd omrekenen', (close) => {
    const draw = () => fill(box, segmented('Omrekenen op', [['total', 'Totaal'], ['ingredient', 'Ingrediënt'], canBase && ['base', 'Basis']].filter(Boolean), mode, (v) => { mode = v; draw(); }),
      mode === 'ingredient' && field('Ingrediënt', ing),
      field(mode === 'total' ? 'Gewenst totaalgewicht' : mode === 'base' ? 'Hoeveelheid basis die je hebt' : 'Hoeveelheid van dit ingrediënt', suffix(amount, 'g')));
    draw();
    return h('form', { novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      const scale = { mode, grams: parseNum(amount.value), name: ing.value };
      if (!(scale.grams > 0)) { error.textContent = 'Vul een hoeveelheid boven 0 in.'; amount.focus(); return; }
      if (!scaleFactor(comp, scale)) { error.textContent = 'Op dit ingrediënt kan niet worden omgerekend.'; return; }
      close(scale);
    } }, h('p', { class: 'hint' }, 'Reken het recept om naar een totaalgewicht, of naar wat je van één ingrediënt in huis hebt. Dit vervangt de gekozen portie.'), box, error,
    h('div', { class: 'row end' }, button('Annuleren', () => close()), button('Omrekenen', null, { kind: 'primary', type: 'submit' })));
  });
}

function ratingDialog(version) {
  let value = version.rating || 0;
  const show = h('div', { class: 'big-stars' });
  const draw = () => fill(show, stars(value, { empty: true }), h('output', {}, value ? String(value).replace('.', ',') : 'Geen score'));
  draw();
  return dialog('Beoordelen', (close) => [show,
    h('input', { type: 'range', min: 0, max: 5, step: 0.1, value, 'aria-label': 'Score van 0 tot 5', oninput: (e) => { value = Number(e.target.value); draw(); } }),
    h('div', { class: 'row end' }, button('Annuleren', () => close()), button('Opslaan', () => close(value), { kind: 'primary' }))]);
}

/** Het recept zelf. Werkt ook voor een los gedeeld recept (book = null). */
export function recipePane(recipe, book, redraw) {
  const versions = model.versionsOf(recipe.id);
  if (!versions.length) return empty('book', recipe.name, 'Dit recept heeft geen versies.');
  if (!scales.has(recipe.id)) setVersion(recipe.id, null);
  const st = scales.get(recipe.id);
  const best = model.best(recipe);
  const version = versions.find((v) => v.id === st.version) || best;
  const index = versions.indexOf(version);
  const isMine = model.isMine(recipe);
  const base = model.baseFor(version);
  const full = model.compFor(recipe, version);
  const opts = { portions: book?.portions, own: version.portions, total: full.total };
  const scale = st.advanced || { mode: 'portion', size: st.size, count: st.count };
  const factor = scaleFactor(full, scale, opts) || 1;
  const comp = scaleComp(full, factor);
  const set = (patch) => { Object.assign(st, patch); redraw(); };
  const addToList = () => attempt(() => model.addToList(recipe, version, full, factor, portionGrams(st.size, opts)), 'Toegevoegd aan je lijst.');
  const edit = () => go(`recept-bewerken/${recipe.book_id}/${recipe.id}/${version.id}`);
  const afterRemove = (what) => { if (what === 'one') setVersion(recipe.id, null); if (what === 'one') redraw(); else if (what) go(`boek/${recipe.book_id}`); };

  const countInput = h('input', { type: 'number', min: 1, step: 1, inputmode: 'numeric', value: st.count, 'aria-label': 'Aantal porties', onchange: (e) => set({ count: Math.max(1, Math.round(Number(e.target.value)) || 1), advanced: null }) });
  const describe = { total: (s) => `Totaal ${fmtG(s.grams)} g`, ingredient: (s) => `${fmtG(s.grams)} g ${s.name}`, base: (s) => `${fmtG(s.grams)} g basis` };
  const source = portionSource(st.size, opts);

  const actions = isMine ? [
    { ico: 'edit', label: 'Bewerken of nieuwe versie', run: edit },
    { ico: 'list', label: 'Toevoegen aan lijst', run: addToList },
    { ico: 'share', label: 'Delen', run: () => shareDialog({ recipe }) },
    { ico: 'archive', label: 'Archiveren', run: async () => { if (await archiveItem('recipes', recipe)) go(`boek/${recipe.book_id}`); } },
    { ico: 'trash', label: 'Verwijderen', danger: true, run: async () => afterRemove(await removeRecipe(recipe, version)) },
  ] : [
    { ico: 'list', label: 'Toevoegen aan lijst', run: addToList },
    { ico: 'copy', label: 'Kopiëren naar mijn boeken', run: () => copyToMine({ recipe }) },
  ];
  const prep = prepItems(version.oven);
  const scaled = st.advanced || st.size !== 'M' || st.count !== 1;

  return h('div', { class: 'recipe' },
    h('section', { class: 'portion-bar' },
      h('div', { class: 'portion-top' }, segmented('Portiegrootte', SIZES.map((s) => [s, s, `${fmtG(portionGrams(s, opts))} g`]), st.advanced ? null : st.size, (v) => set({ size: v, advanced: null })),
        h('div', { class: 'stepper' }, iconButton('minus', 'Een portie minder', () => set({ count: Math.max(1, st.count - 1), advanced: null })), countInput, iconButton('plus', 'Een portie meer', () => set({ count: st.count + 1, advanced: null }))),
        button('Geavanceerd', async () => { const s = await advancedDialog(full, recipe.is_base, st.advanced); if (s) set({ advanced: s }); }, { kind: st.advanced ? 'primary' : '', ico: 'scale' }),
        scaled && button('Herstellen', () => set({ advanced: null, size: 'M', count: 1 }), { ico: 'restore' }),
        help('Portiegrootte', 'Kies klein, middel of groot en het aantal porties. De tabel rekent direct mee.',
          { recept: 'De maten van dit recept zijn in het recept zelf ingevuld.', boek: 'De maten van dit recept zijn de vaste maten van het receptenboek.', percentage: 'Middel is het recept zoals het is ingevoerd. Klein en groot worden met een percentage berekend.' }[source],
          'Bij Geavanceerd reken je om op totaalgewicht, op één ingrediënt of op de hoeveelheid basis. Met Herstellen ga je terug naar één portie middel.')),
      st.advanced && h('p', { class: 'chip-line' }, h('span', { class: 'chip' }, describe[st.advanced.mode](st.advanced), iconButton('close', 'Omrekening opheffen', () => set({ advanced: null }))))),
    h('header', { class: 'recipe-head' },
      h('div', {}, h('h2', {}, recipe.name), h('p', { class: 'meta' }, recipe.is_base && h('span', { class: 'chip' }, 'Basisrecept'), (recipe.categories || []).map((c) => h('span', { class: 'chip' }, c)))),
      menuButton(`Opties voor ${recipe.name}`, () => actions)),
    h('div', { class: 'version-bar' },
      iconButton('back', 'Vorige versie', () => set({ version: versions[index - 1].id }), { disabled: index === 0 }),
      h('span', {}, h('strong', {}, `Versie ${index + 1} van ${versions.length}`), h('small', {}, fmtDate(version.date))),
      iconButton('next', 'Volgende versie', () => set({ version: versions[index + 1].id }), { disabled: index === versions.length - 1 }),
      h('div', { class: 'version-marks' },
        recipe.best_version_id === version.id ? h('span', { class: 'chip best' }, icon('check'), 'Beste versie')
          : isMine && button('Markeer als beste', () => attempt(() => model.put('recipes', { ...recipe, best_version_id: version.id }), `Versie ${index + 1} is nu de beste versie.`), { kind: 'small' }),
        isMine ? h('button', { type: 'button', class: 'rate', 'aria-label': 'Beoordelen', title: 'Beoordelen', onclick: async () => { const r = await ratingDialog(version); if (r != null) attempt(() => model.put('recipe_versions', { ...version, rating: r })); } }, stars(version.rating, { empty: true })) : stars(version.rating))),
    base && h('p', { class: 'hint' }, 'Met basis ', isMine ? h('a', { href: `#/boek/${base.recipe.book_id}/${base.recipe.id}` }, base.name) : base.name, `, versie ${base.number}${base.recipe.best_version_id === base.version.id ? ' (beste versie)' : ' (nieuwste versie)'}.`),
    version.base_recipe_id && !base && note('De basis van dit recept is niet beschikbaar. De tabel toont alleen het recept zelf.'),
    ingredientTable(comp, { units: model.units(recipe.owner) }),
    h('div', { class: 'row' }, button('Toevoegen aan lijst', addToList, { ico: 'list' }), button('Kopieer als tekst', () => copyText(recipeText({ name: recipe.name, number: index + 1, count: versions.length, comp, oven: prepLine(version.oven), steps: version.steps, notes: version.notes })), { ico: 'copy' })),
    prep.length > 0 && h('section', { class: 'panel prep' }, h('h3', {}, icon(isOven(version.oven) ? 'oven' : 'clock'), prepLabel(version.oven)), h('dl', {}, prep.map((i) => [h('dt', {}, i.name), h('dd', {}, i.value)]))),
    version.steps.length > 0 && h('section', { class: 'panel' }, h('h3', {}, 'Stappenplan'), h('ol', { class: 'steps' }, version.steps.map((s) => h('li', {}, s)))),
    version.notes && h('section', { class: 'panel' }, h('h3', {}, 'Notities'), h('p', { class: 'pre' }, version.notes)),
    base?.version.notes && h('section', { class: 'panel quiet' }, h('h3', {}, `Notities bij basis ${base.name}`), h('p', { class: 'pre' }, base.version.notes)));
}

export function bookView(bookId, recipeId) {
  const book = store.get('books', bookId);
  if (!book) return null;
  const isMine = model.isMine(book);
  const recipe = recipeId ? store.get('recipes', recipeId) : null;
  if (recipeId && (!recipe || recipe.book_id !== bookId)) return null;
  const detail = h('div', { class: 'detail-pane' });
  const redraw = () => {
    if (!recipe) return;
    fill(detail, h('button', { type: 'button', class: 'picker', onclick: () => dialog('Kies een recept', (close) => recipeList(bookId, recipe.id, close)) }, icon('search'), h('span', {}, recipe.name), icon('down')),
      recipePane(store.get('recipes', recipe.id), book, redraw));
  };
  const newRecipe = (kind) => go(`recept-bewerken/${bookId}/${kind}`);
  if (recipe) redraw();
  else {
    fill(detail, book.info ? h('section', { class: 'panel' }, h('h3', {}, 'Algemene informatie'), h('p', { class: 'pre' }, book.info))
      : h('div', { class: 'only-wide' }, empty('book', 'Kies een recept', 'Kies links een recept om de ingrediënten en het stappenplan te zien.')));
  }
  const actions = [];
  if (isMine) {
    actions.push(book.use_base
      ? menuButton('Nieuw recept', () => [{ ico: 'plus', label: 'Nieuw recept', run: () => newRecipe('nieuw') }, { ico: 'book', label: 'Nieuw basisrecept', run: () => newRecipe('nieuwe-basis') }], { ico: 'plus' })
      : iconButton('plus', 'Nieuw recept', () => newRecipe('nieuw')));
  }
  return { title: book.name, subtitle: isMine ? null : `Van ${model.username(book.owner)}`, back: recipe ? `boek/${bookId}` : 'boeken', nav: 'boeken', actions,
    body: h('div', { class: recipe ? 'split has-detail' : 'split' }, recipeList(bookId, recipeId), detail) };
}

export function sharedRecipeView(recipeId) {
  const recipe = store.get('recipes', recipeId);
  if (!recipe) return null;
  const box = h('div', { class: 'single' });
  const redraw = () => fill(box, note(`Gedeeld door ${model.username(recipe.owner)}. Je kunt meelezen, of een eigen kopie maken en die aanpassen.`, button('Kopiëren', () => copyToMine({ recipe }), { kind: 'small' })), recipePane(recipe, null, redraw));
  redraw();
  return { title: recipe.name, back: 'boeken', nav: 'boeken', body: box };
}
