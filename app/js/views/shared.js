// Onderdelen die op meerdere schermen terugkomen: ingrediëntentabel, deelvenster, kopiëren.
import { h, dialog, formDialog, field, input, select, button, iconButton, choose, attempt, toast, go, confirm, icon } from '../ui.js';
import { fmtG, fmtInput, tidy, rowSum, conversions } from '../domain.js';
import * as model from '../model.js';
import * as store from '../store.js';
import * as cloud from '../cloud.js';

export function ingredientTable(comp, { units = model.units(), baseLink = null } = {}) {
  const split = comp.baseTotal !== 0 && comp.recipeTotal !== 0;
  const cell = (n, strong) => h('td', { class: strong ? 'n strong' : 'n' }, n == null ? '' : `${fmtG(n)} g`);
  const total = (n) => h('td', { class: 'n' }, `${fmtG(n)} g`);
  return h('table', { class: split ? 'ing split' : 'ing' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Ingrediënt'), split && [h('th', { class: 'n' }, 'Basis'), h('th', { class: 'n' }, 'Recept')], h('th', { class: 'n' }, split ? 'Som' : 'Hoeveelheid'))),
    h('tbody', {}, comp.rows.map((r) => {
      const conv = conversions(r.name, rowSum(r), units);
      return h('tr', { class: split && r.base != null ? 'from-base' : '' }, h('th', { scope: 'row' }, r.name, conv && h('small', {}, conv)),
        split && [cell(r.base), cell(r.recipe)], cell(rowSum(r), true));
    })),
    h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Totaal'), split && [total(comp.baseTotal), total(comp.recipeTotal)], total(comp.total))),
    baseLink);
}

/** Delen met een vriend of een andere gebruiker (P9). */
export function shareDialog({ book, recipe }) {
  const item = book || recipe;
  if (!cloud.configured()) {
    return dialog('Delen', () => h('p', {}, 'Delen werkt zodra de app met Supabase is verbonden. Tot die tijd kun je een back-up maken bij "Back-up" en die versturen.'));
  }
  const friends = model.friends();
  const other = input({ placeholder: 'Gebruikersnaam of e-mailadres', autocapitalize: 'none' });
  const otherField = h('div', { hidden: friends.length > 0 }, field('Gebruikersnaam of e-mailadres', other));
  const pick = select([...friends.map((f) => f.name), ['', 'Iemand anders ...']], friends[0]?.name ?? '', (v) => { otherField.hidden = !!v; });
  const shared = model.outgoing().filter((s) => (s.book_id || s.recipe_id) === item.id);
  return formDialog(`${book ? 'Receptenboek' : 'Recept'} "${item.name}" delen`, () => [
    friends.length > 0 && field('Delen met', pick), otherField,
    h('p', { class: 'hint' }, 'De ontvanger krijgt een melding. Na accepteren kan die persoon meelezen en een eigen kopie maken, maar niets in jouw versie wijzigen.'),
    shared.length > 0 && h('div', { class: 'stack' }, h('strong', {}, 'Nu gedeeld met'), shared.map((s) => {
      const row = h('div', { class: 'line' }, h('span', {}, model.username(s.recipient), s.status === 'pending' && h('small', {}, ' nog niet geaccepteerd')),
        button('Stoppen', async () => { if (await attempt(() => cloud.removeShare(s.id), 'Delen is gestopt.')) row.remove(); }, { kind: 'small' }));
      return row;
    })),
  ], { submit: 'Verzenden', onsubmit: async () => {
    const who = (friends.length && pick.value) || other.value.trim();
    if (!who) throw new Error('Vul in met wie je wilt delen.');
    await cloud.share(who, book ? { bookId: book.id } : { recipeId: recipe.id });
    toast(`Verstuurd naar ${who}.`);
  } });
}

/** Kopie maken van een (gedeeld) boek of recept in de eigen verzameling. */
export async function copyToMine({ book, recipe }) {
  if (book) {
    const data = model.bundle({ bookId: book.id });
    const plan = await unitPlan(data, model.username(book.owner), { copy: true });
    if (!plan) return;
    const r = await attempt(() => model.cloneIn(data, null, plan), 'Het boek staat nu bij je eigen boeken.');
    if (r) go(`boek/${r.bookId}`);
    return;
  }
  const targets = model.books();
  if (!targets.length) { toast('Maak eerst een eigen receptenboek aan.', { error: true }); return; }
  const id = targets.length === 1 ? targets[0].id : await choose('Kopiëren naar', null, targets.map((b) => ({ value: b.id, label: b.name })));
  if (!id) return;
  const data = model.bundle({ recipeId: recipe.id });
  const plan = await unitPlan(data, model.username(recipe.owner), { copy: true });
  if (!plan) return;
  const r = await attempt(() => model.cloneIn(data, store.get('books', id), plan), 'Het recept is gekopieerd.');
  if (r) go(`boek/${id}/${r.recipeId || ''}`);
}

/** Vraagt wat er weg moet: deze versie of alles. Bewaakt dat een gebruikte basis blijft bestaan. */
export async function removeRecipe(recipe, version = null) {
  const versions = model.versionsOf(recipe.id);
  const users = recipe.is_base ? model.usersOfBase(recipe.id) : [];
  let what = 'all';
  if (version && versions.length > 1) {
    what = await choose(`${recipe.name} verwijderen`, 'Dit kun je niet ongedaan maken. Archiveren kan ook; dan kun je het recept later terugzetten.', [
      { value: 'one', label: `Alleen versie ${versions.indexOf(version) + 1}`, danger: true },
      { value: 'all', label: `Het hele recept`, text: `Alle ${versions.length} versies`, danger: true }]);
    if (!what) return false;
  }
  if (what === 'one') { await model.deleteVersion(recipe, version); toast('De versie is verwijderd.'); return 'one'; }
  if (users.length) {
    await dialog('Deze basis is nog in gebruik', () => [h('p', {}, `${recipe.name} wordt gebruikt in: ${users.map((u) => u.name).join(', ')}.`),
      h('p', {}, 'Kies in die recepten eerst een andere basis, of archiveer de basis.')]);
    return false;
  }
  if (versions.length <= 1 || !version) {
    if (!(await confirm(`${recipe.name} verwijderen`, 'Dit kun je niet ongedaan maken.', 'Verwijderen', true))) return false;
  }
  await model.deleteRecipe(recipe); toast(`${recipe.name} is verwijderd.`); return 'all';
}
export async function archiveItem(table, row) {
  const isBook = table === 'books';
  if (!(await confirm(`${row.name} archiveren`, `${isBook ? 'Het receptenboek' : 'Het recept'} verdwijnt uit je overzicht. Je kunt het altijd terugzetten via Archief.`, 'Archiveren'))) return false;
  await model.archive(table, row);
  toast(`${row.name} is gearchiveerd.`, { action: 'Ongedaan maken', onaction: () => model.restore(table, store.get(table, row.id)) });
  return true;
}
export async function removeBook(book) {
  const n = model.allRecipesOf(book.id).length;
  if (!(await confirm(`${book.name} verwijderen`, `Dit verwijdert het boek met ${n} ${n === 1 ? 'recept' : 'recepten'} definitief. Dit kun je niet ongedaan maken.`, 'Verwijderen', true))) return false;
  await model.deleteBook(book); toast(`${book.name} is verwijderd.`); return true;
}
export const note = (text, ...actions) => h('div', { class: 'note' }, icon('info'), h('p', {}, text), actions);

/** Een eigen recept voorstellen aan de beheerder van een gedeeld boek. */
export function suggestDialog(book) {
  const owner = model.username(book.owner);
  const options = model.books().flatMap((b) => model.recipesOf(b.id).filter((r) => !r.is_base).map((r) => [r.id, `${r.name} (${b.name})`]));
  const STATUS = { pending: `Wacht op ${owner}`, accepted: 'Geaccepteerd', declined: 'Niet overgenomen' };
  const earlier = model.mySuggestions(book.id);
  const history = earlier.length > 0 && h('div', {}, h('strong', {}, 'Eerder voorgesteld'), earlier.map((s) => {
    const row = h('div', { class: 'line' }, h('span', {}, s.title, h('small', {}, STATUS[s.status])),
      button(s.status === 'pending' ? 'Intrekken' : 'Opruimen', async () => { if (await attempt(() => cloud.removeSuggestion(s.id))) row.remove(); }, { kind: 'small' }));
    return row;
  }));
  if (!options.length) return dialog('Recept voorstellen', () => [h('p', {}, 'Maak het recept eerst aan in een eigen receptenboek. Daarna kun je het hier voorstellen.'), history]);
  const pick = select(options, options[0][0]);
  const note = input({ maxlength: 300, placeholder: 'Bijvoorbeeld: lekker voor de zomer' });
  return formDialog('Recept voorstellen', () => [
    h('p', { class: 'hint' }, `Kies een eigen recept voor ${book.name}. ${owner} krijgt een melding en bepaalt of het in het boek komt. Je eigen recept verandert niet.`),
    field('Recept', pick), field('Bericht (niet verplicht)', note), history,
  ], { submit: 'Voorstellen', onsubmit: async () => {
    const recipe = store.get('recipes', pick.value);
    await cloud.suggest(book.id, recipe.name, note.value.trim(), model.bundle({ recipeId: recipe.id }));
    toast(`${recipe.name} is voorgesteld aan ${owner}.`);
  } });
}

/** Regels voor de bereiding: waar het om gaat en (in een recept) wat daarbij hoort. */
export function prepRows(items, { values = true, onchange = () => {} } = {}) {
  const box = h('div', { class: 'prep-rows' });
  const inputs = new WeakMap();
  const add = (item = {}) => {
    const name = input({ value: item.name || '', maxlength: 60, list: 'bereidingen', placeholder: values ? 'Waar gaat het om?' : 'Bijvoorbeeld Temperatuur', 'aria-label': 'Waar gaat het om' });
    const value = values && input({ value: item.value || '', maxlength: 300, placeholder: 'Hoeveelheid of omschrijving', 'aria-label': 'Hoeveelheid of omschrijving' });
    const row = h('div', { class: values ? 'prep-row' : 'prep-row names' }, name, value, iconButton('trash', 'Regel verwijderen', () => { row.remove(); onchange(); }));
    inputs.set(row, { name, value });
    box.append(row);
    return name;
  };
  const set = (list) => { box.replaceChildren(); list.forEach(add); };
  set(items);
  return {
    el: h('div', {}, values && h('div', { class: 'prep-row prep-head', 'aria-hidden': 'true' }, h('span', {}, 'Waar gaat het om'), h('span', {}, 'Hoeveelheid of omschrijving')), box,
      h('datalist', { id: 'bereidingen' }, ['Temperatuur', 'Tijd', 'Stand', 'Rusttijd', 'Vorm', 'Toelichting'].map((x) => h('option', { value: x }))),
      button('Regel toevoegen', () => { add().focus(); onchange(); }, { ico: 'plus', kind: 'small' })),
    set,
    rows: () => [...box.children].map((row) => { const { name, value } = inputs.get(row); return { nameEl: name, valueEl: value, name: tidy(name.value), value: value ? value.value.trim() : '' }; }),
  };
}

/**
 * Een ander gewicht per eenheid raakt recepten die in die eenheid zijn ingevoerd: vraag wat er gelijk moet blijven.
 * Geeft 'amount', 'grams', 'none' (geen recepten) of undefined (geannuleerd).
 */
export async function askUnit(change, { skip = null, data = null } = {}) {
  const { ingredient, unit, to } = change;
  const x = model.unitImpact(change, { skip, data });
  if (!x) return 'none';
  const n = (v) => fmtInput(Math.round(v * 100) / 100);
  return choose(`${tidy(ingredient)}: 1 ${unit} wordt ${fmtInput(to)} g`, `${data ? 'In de kopie: ' : ''}${x.recipes === 1 ? '1 recept is' : `${x.recipes} recepten zijn`} ingevoerd in ${unit}. Wat moet daar gelijk blijven? Voorbeeld uit ${x.name}: ${n(x.amount)} ${unit} is nu ${n(x.grams)} g.`, [
    { value: 'amount', label: `Aantal ${unit} blijft gelijk`, text: `Het blijft ${n(x.amount)} ${unit} en wordt ${n(x.amount * to)} g.` },
    { value: 'grams', label: 'Aantal gram blijft gelijk', text: `Het blijft ${n(x.grams)} g en wordt ${n(x.grams / to)} ${unit}.` }]);
}

/**
 * Vraagt welke eenheden van een ander je overneemt. Bij een eenheid die je zelf al hebt met een ander gewicht
 * kies je welke geldt; zo ontstaan er nooit twee. Geeft een plan voor model.cloneIn of applyUnitPlan, of undefined.
 */
export async function unitPlan(data, from, { copy = false } = {}) {
  const { fresh, conflicts } = model.unitDiff(data.units);
  if (!fresh.length && !conflicts.length) return { add: [], take: [], align: [] };
  const skip = new Set(); const take = new Set();
  const gram = (n) => `${fmtInput(n)} g`;
  return formDialog('Eenheden overnemen', () => [
    h('p', { class: 'hint' }, `${from} gebruikt in deze recepten eigen eenheden. Kies wat je wilt overnemen.`),
    fresh.length > 0 && h('fieldset', { class: 'check-list' }, h('legend', {}, 'Nieuw voor jou'), fresh.map((u) => h('label', {}, h('input', { type: 'checkbox', checked: true, onchange: (e) => (e.target.checked ? skip.delete(u) : skip.add(u)) }), `${u.ingredient}: 1 ${u.unit} = ${gram(u.grams)}`))),
    conflicts.length > 0 && [h('strong', {}, 'Heb je al, met een ander gewicht'), conflicts.map((u) => field(`${u.ingredient}, 1 ${u.unit}`,
      select([['own', `Van mij: ${gram(u.own)}`], ['theirs', `Van ${from}: ${gram(u.grams)}`]], 'own', (v) => (v === 'theirs' ? take.add(u) : take.delete(u)))))],
  ], { submit: copy ? 'Verder' : 'Overnemen', onsubmit: async () => {
    const plan = { add: fresh.filter((u) => !skip.has(u)), take: [], align: [] };
    for (const u of conflicts) {
      const theirs = take.has(u);
      if (!theirs && !copy) continue;
      // Overnemen raakt je eigen recepten; je eigen gewicht houden raakt de kopie.
      const keep = theirs ? await askUnit({ ingredient: u.ingredient, unit: u.unit, from: u.own, to: u.grams })
        : await askUnit({ ingredient: u.ingredient, unit: u.unit, from: u.grams, to: u.own }, { data });
      if (!keep) throw new Error(`Kies nog wat bij ${u.ingredient} gelijk moet blijven.`);
      (theirs ? plan.take : plan.align).push({ ...u, keep });
    }
    return plan;
  } });
}
/** Na accepteren, of later via het menu van een gedeeld boek of recept. */
export async function takeUnits({ book, recipe }, { quiet = false } = {}) {
  const item = book || recipe;
  const data = item && model.bundle(book ? { bookId: book.id } : { recipeId: recipe.id });
  if (!data) return;
  const { fresh, conflicts } = model.unitDiff(data.units);
  if (!fresh.length && !conflicts.length) { if (!quiet) toast('Er zijn geen andere eenheden om over te nemen.'); return; }
  const plan = await unitPlan(data, model.username(item.owner));
  if (plan) await attempt(() => model.applyUnitPlan(plan), plan.add.length || plan.take.length ? 'De eenheden zijn overgenomen.' : 'Je eenheden zijn niet veranderd.');
}
