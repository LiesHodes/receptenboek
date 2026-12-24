// P3/P4: overzicht van receptenboeken. P5/P6: boek aanmaken en bewerken.
import { h, button, iconButton, menuButton, go, toast, field, input, number, suffix, textarea, select, toggle, segmented, help, empty, icon, fill, attempt } from '../ui.js';
import { DEFAULT_PORTIONS, SIZE_LABELS, portionSummary, fmtInput, parseNum, tidy, key, prepDefaults } from '../domain.js';
import * as model from '../model.js';
import * as store from '../store.js';
import * as cloud from '../cloud.js';
import { shareDialog, suggestDialog, prepRows, copyToMine, takeUnits, archiveItem, removeBook } from './shared.js';

const plural = (n) => `${n} ${n === 1 ? 'recept' : 'recepten'}`;

function card(book, items, sub) {
  return h('article', { class: `book-card c-${book.color}` },
    h('a', { class: 'book-link', href: `#/boek/${book.id}` }, h('h2', {}, book.name)),
    menuButton(`Opties voor ${book.name}`, () => items, { cls: 'on-color' }),
    h('div', { class: 'book-body' }, h('p', { class: 'count' }, plural(model.recipesOf(book.id).filter((r) => !r.is_base).length)),
      book.description && h('p', {}, book.description),
      h('dl', { class: 'book-portions', 'aria-label': 'Standaard porties' }, portionSummary(book.portions).map(([s, v]) => h('div', {}, h('dt', { title: SIZE_LABELS[s] }, s), h('dd', {}, v)))), sub && h('p', { class: 'hint' }, sub)));
}

export function booksView() {
  const own = model.books();
  const accepted = model.incoming('accepted');
  const shared = accepted.map((s) => ({ s, book: s.book_id && store.get('books', s.book_id), recipe: s.recipe_id && store.get('recipes', s.recipe_id) }));
  const stop = (s) => ({ ico: 'close', label: 'Niet meer volgen', danger: true, run: () => attempt(() => cloud.removeShare(s.id), 'Dit item staat niet meer in je overzicht.') });
  const body = [];
  if (!own.length && !shared.length) {
    body.push(empty('book', 'Begin met je eerste receptenboek', 'Maak een leeg boek aan en voeg daarna je recepten toe. Heb je een back-up, dan kun je die terugzetten.',
      button('Nieuw receptenboek', () => go('boek-bewerken/nieuw'), { kind: 'primary', ico: 'plus' }), button('Back-up terugzetten', () => go('gegevens'), { ico: 'transfer' })));
  } else {
    body.push(h('div', { class: 'cards' }, own.map((b) => card(b, [
      { ico: 'edit', label: 'Bewerken', run: () => go(`boek-bewerken/${b.id}`) },
      { ico: 'share', label: 'Delen', run: () => shareDialog({ book: b }) },
      { ico: 'archive', label: 'Archiveren', run: () => archiveItem('books', b) },
      { ico: 'trash', label: 'Verwijderen', danger: true, run: () => removeBook(b) },
    ])), h('button', { type: 'button', class: 'add-card', onclick: () => go('boek-bewerken/nieuw') }, icon('plus'), 'Nieuw receptenboek')));
  }
  if (shared.length) {
    body.push(h('h2', { class: 'section' }, 'Gedeeld met mij'), h('div', { class: 'cards' }, shared.map(({ s, book, recipe }) => {
      if (book) return card(book, [{ ico: 'plus', label: 'Recept voorstellen', run: () => suggestDialog(book) }, { ico: 'copy', label: 'Kopiëren naar mijn boeken', run: () => copyToMine({ book }) }, { ico: 'scale', label: 'Eenheden overnemen', run: () => takeUnits({ book }) }, stop(s)], `Van ${model.username(s.owner)}`);
      return h('article', { class: 'book-card c-nacht' },
        recipe ? h('a', { class: 'book-link', href: `#/gedeeld/${recipe.id}` }, h('h2', {}, recipe.name)) : h('div', { class: 'book-link' }, h('h2', {}, s.title)),
        menuButton(`Opties voor ${s.title}`, () => [recipe && { ico: 'copy', label: 'Kopiëren naar mijn boeken', run: () => copyToMine({ recipe }) }, recipe && { ico: 'scale', label: 'Eenheden overnemen', run: () => takeUnits({ recipe }) }, stop(s)], { cls: 'on-color' }),
        h('div', { class: 'book-body' }, h('p', { class: 'count' }, s.book_id ? 'Receptenboek' : 'Los recept'), h('p', { class: 'hint' }, recipe ? `Van ${model.username(s.owner)}` : 'Op dit moment niet beschikbaar.')));
    })));
  }
  return { title: 'Receptenboeken', nav: 'boeken', actions: [help('Receptenboeken', 'Elk receptenboek is een eigen verzameling, bijvoorbeeld brood, ijs of patisserie. Tik op een boek om het te openen.',
    'Met de drie puntjes kun je een boek bewerken, delen, archiveren of verwijderen. Een gearchiveerd boek kun je altijd terugzetten.'),
  iconButton('plus', 'Nieuw receptenboek', () => go('boek-bewerken/nieuw'))], body };
}

export const COLORS = [['petrol', 'Petrol'], ['bes', 'Bes'], ['klei', 'Klei'], ['mosterd', 'Mosterd'], ['salie', 'Salie'], ['nacht', 'Nacht']];

export function bookEditView(id) {
  const isNew = id === 'nieuw';
  const saved = isNew ? null : store.get('books', id);
  if (!isNew && (!saved || !model.isMine(saved))) return null;
  const b = structuredClone(saved || model.emptyBook());
  const p = { ...structuredClone(DEFAULT_PORTIONS), ...b.portions };
  const guard = { dirty: false };

  const name = input({ value: b.name, maxlength: 80, required: true, placeholder: 'Bijvoorbeeld IJs' });
  const description = textarea({ value: b.description, maxlength: 500 });
  const info = textarea({ value: b.info, maxlength: 20000, rows: 3 });
  const error = h('p', { class: 'error-text', role: 'alert' });
  const g = Object.fromEntries(['S', 'M', 'L'].map((s) => [s, number({ value: fmtInput(p.grams[s]), 'aria-label': `${SIZE_LABELS[s]} in gram` })]));
  const pct = { S: number({ value: fmtInput(p.pct.S), 'aria-label': 'Klein: procent minder' }), L: number({ value: fmtInput(p.pct.L), 'aria-label': 'Groot: procent meer' }) };
  const sizes = h('div', { class: 'stack' });
  const line = (label, el) => h('div', { class: 'size-line' }, h('span', { class: 'size-tag' }, label), el);
  const drawSizes = () => fill(sizes, p.mode === 'fixed' ? [
    line('Klein', suffix(g.S, 'g')), line('Middel', suffix(g.M, 'g')), line('Groot', suffix(g.L, 'g')),
  ] : [
    h('p', { class: 'hint' }, 'Gebruikt als een recept geen eigen portiegrootte heeft. Middel is het recept zoals je het invoert.'),
    line('Klein', suffix(pct.S, '% minder')), line('Middel', h('output', {}, '100%')), line('Groot', suffix(pct.L, '% meer')),
  ]);
  drawSizes();
  const prep = { mode: 'oven', label: '', ...b.prep };
  const prepName = input({ value: prep.label, maxlength: 40, placeholder: 'Bijvoorbeeld IJsmachine of Koelkast' });
  const prepNames = (mode) => prepDefaults(mode, b.prep).map((n) => ({ name: n }));
  const prepList = prepRows(prepNames(prep.mode), { values: false, onchange: () => { guard.dirty = true; } });
  const prepNameField = field('Naam van de bereiding', prepName);
  const prepFields = h('div', { class: 'stack' }, prepNameField, h('div', { class: 'field' }, h('span', { class: 'label' }, 'Standaardregels'), h('small', { class: 'hint' }, 'Hiermee begint elk nieuw recept, bijvoorbeeld Temperatuur of Draaitijd. De waarde vul je in het recept in.'), prepList.el));
  const drawPrep = () => { prepFields.hidden = prep.mode === 'none'; prepNameField.hidden = prep.mode !== 'custom'; };
  const prepSelect = select([['oven', 'Oven'], ['custom', 'Eigen invulling'], ['none', 'Geen']], prep.mode, (v) => {
    const now = prepList.rows().map((r) => r.name).join('|');
    if (v !== 'none' && ['', prepDefaults('oven').join('|')].includes(now)) prepList.set(prepNames(v)); // nog niets zelf ingevuld
    prep.mode = v; drawPrep(); guard.dirty = true;
  });
  drawPrep();
  const colorRow = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Kleur' });
  const drawColors = () => fill(colorRow, COLORS.map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(b.color === v), 'aria-label': l, title: l, class: `swatch c-${v}`, onclick: () => { b.color = v; guard.dirty = true; drawColors(); } }, b.color === v && icon('check'))));
  drawColors();
  const baseToggle = toggle('Basisreceptuur', b.use_base, (v) => {
    if (!v && model.allRecipesOf(b.id).some((r) => r.is_base)) {
      baseToggle.querySelector('input').checked = true;
      toast('Er staan nog basisrecepten in dit boek. Verwijder die eerst.', { error: true });
      return;
    }
    b.use_base = v;
  }, help('Basisreceptuur', 'Zet dit aan als veel recepten met dezelfde basis beginnen, zoals bij ijs. Je maakt dan basisrecepten, en in een gewoon recept vul je alleen in wat erbij komt.',
    'De app toont bij zo\'n recept de basis, het recept en de som naast elkaar. Verbeter je de basis, dan rekenen alle recepten met de nieuwe versie.'));

  const save = async (e) => {
    e.preventDefault();
    const title = tidy(name.value);
    const problem = (el, text) => { error.textContent = text; el.focus(); };
    if (!title) return problem(name, 'Vul een naam in.');
    if (model.books().some((x) => x.id !== b.id && key(x.name) === key(title))) return problem(name, 'Je hebt al een receptenboek met deze naam.');
    if (p.mode === 'fixed') {
      for (const s of ['S', 'M', 'L']) {
        const v = g[s].value.trim() ? parseNum(g[s].value) : null;
        if (v !== null && !(v > 0)) return problem(g[s], `Vul bij ${SIZE_LABELS[s]} een gewicht boven 0 in.`);
        p.grams[s] = v;
      }
      if (!p.grams.M) return problem(g.M, 'Vul minstens de middelste portie in. Klein en groot rekent de app anders zelf uit.');
    } else {
      const [s, l] = [parseNum(pct.S.value), parseNum(pct.L.value)];
      if (!(s >= 0 && s < 100)) return problem(pct.S, 'Klein: vul een percentage van 0 tot 100 in.');
      if (!(l >= 0 && l <= 1000)) return problem(pct.L, 'Groot: vul een percentage van 0 of hoger in.');
      p.pct = { S: s, L: l };
    }
    prep.label = tidy(prepName.value);
    prep.items = [...new Map(prepList.rows().filter((r) => r.name).map((r) => [key(r.name), r.name])).values()];
    guard.dirty = false;
    await attempt(() => model.put('books', { ...b, name: title, description: description.value.trim(), info: info.value.trim(), portions: p, prep, categories: store.get('books', b.id)?.categories || b.categories }), isNew ? 'Het receptenboek is aangemaakt.' : 'De wijzigingen zijn opgeslagen.');
    return go(isNew ? `boek/${b.id}` : 'boeken');
  };
  return { title: isNew ? 'Nieuw receptenboek' : `${saved.name} bewerken`, back: 'boeken', nav: 'boeken', live: false, guard,
    body: h('form', { class: 'panel form', novalidate: true, onsubmit: save, oninput: () => { guard.dirty = true; } },
      field('Naam receptenboek', name), field('Korte omschrijving', description),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Kleur'), colorRow), baseToggle,
      h('div', { class: 'field' }, h('div', { class: 'label-row' }, h('span', { class: 'label' }, 'Portiegroottes'),
        help('Portiegroottes', 'Vaste groottes: elke portie heeft altijd hetzelfde gewicht. Handig voor ijs, waar de machine de maat bepaalt.',
          'Percentages: klein en groot worden berekend vanuit het recept zelf. Handig voor patisserie, waar elk recept een andere maat heeft.',
          'In elk recept kun je daarnaast eigen portiegroottes invullen. Die gaan altijd voor.')),
      (() => { const box = h('div'); const draw = () => fill(box, segmented('Soort portiegrootte', [['fixed', 'Vaste grootte'], ['percent', 'Percentage']], p.mode, (v) => { p.mode = v; guard.dirty = true; draw(); drawSizes(); })); draw(); return box; })(), sizes),
      field('Bereiding', prepSelect, { help: help('Bereiding', 'Niet alles gaat in de oven. Kies hier wat in dit boek gebruikelijk is. Nieuwe recepten beginnen met deze keuze.', 'Bij eigen invulling geef je zelf een naam, bijvoorbeeld IJsmachine, Koelkast of Pan. Per recept kun je altijd iets anders kiezen.') }), prepFields,
      field('Algemene informatie', info, { hint: 'Werkwijzen en aandachtspunten die voor het hele boek gelden.' }), error,
      h('div', { class: 'row end' }, button('Annuleren', () => go('boeken')), button('Opslaan', null, { kind: 'primary', type: 'submit' }))) };
}
