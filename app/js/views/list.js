// De receptenlijst: recepten verzamelen, bijstellen met + en -, totalen en export.
import { h, button, iconButton, number, select, help, empty, go, fill, copyText, confirm, attempt, toast, segmented } from '../ui.js';
import { listComp, listPortion, adjustList, mergeComps, listText, fmtG, parseNum } from '../domain.js';
import * as model from '../model.js';
import * as store from '../store.js';
import { ingredientTable } from './shared.js';

let bookFilter = '';
const step = new Map(); // per regel: laatst gebruikte stap

function item(it) {
  const s = step.get(it.id) || { amount: '1', unit: 'portie' };
  step.set(it.id, s);
  const comp = listComp(it);
  const change = (sign) => {
    const n = parseNum(s.amount);
    if (!(n > 0)) { toast('Vul een hoeveelheid boven 0 in.', { error: true }); return; }
    const factor = adjustList(it, n, s.unit, sign);
    if (!factor) { toast('Dan blijft er niets over. Verwijder het recept als je het niet meer nodig hebt.', { error: true }); return; }
    attempt(() => model.put('list_items', { ...it, factor }));
  };
  const portions = comp.total / listPortion(it);
  return h('article', { class: 'panel list-item' }, h('header', {}, h('div', {}, h('h3', {}, it.name), h('p', { class: 'hint' }, `Versie ${it.number}`)),
    h('div', { class: 'amount' }, h('strong', {}, `${fmtG(comp.total)} g`), h('small', {}, `${fmtG(Math.round(portions * 10) / 10)} ${Math.abs(portions - 1) < 0.05 ? 'portie' : 'porties'}`)),
    iconButton('trash', `${it.name} van de lijst halen`, async () => { await store.write([{ table: 'list_items', id: it.id }]); toast(`${it.name} is van de lijst gehaald.`, { action: 'Ongedaan maken', onaction: () => model.put('list_items', it) }); })),
  h('div', { class: 'adjust' }, iconButton('minus', 'Minder', () => change(-1)), number({ value: s.amount, 'aria-label': 'Hoeveelheid om te veranderen', oninput: (e) => { s.amount = e.target.value; } }),
    select([['portie', 'portie'], ['gram', 'gram']], s.unit, (v) => { s.unit = v; }, { 'aria-label': 'Eenheid' }), iconButton('plus', 'Meer', () => change(1))),
  h('details', {}, h('summary', {}, 'Ingrediënten'), ingredientTable(comp)));
}

export function listView() {
  const all = model.list();
  const books = [...new Set(all.map((i) => i.book_id))].map((id) => [id, store.get('books', id)?.name || 'Gedeeld']);
  if (!books.some(([id]) => id === bookFilter)) bookFilter = '';
  const items = all.filter((i) => !bookFilter || i.book_id === bookFilter);
  const box = h('div');
  const actions = [help('Lijst', 'Verzamel hier wat je gaat maken. De app telt alle ingrediënten bij elkaar op.', 'Met plus en min maak je een recept groter of kleiner, in porties of in gram.', 'Kopieer als tekst zet de lijst op je klembord, bijvoorbeeld voor WhatsApp of een boodschappenlijst.')];
  if (!all.length) return { title: 'Lijst', nav: 'lijst', actions, body: empty('list', 'Je lijst is leeg', 'Open een recept en kies "Toevoegen aan lijst".', button('Naar receptenboeken', () => go('boeken'), { kind: 'primary' })) };
  fill(box, books.length > 1 && segmented('Receptenboek', [['', 'Alles'], ...books], bookFilter, (v) => { bookFilter = v; dispatchEvent(new Event('hertekenen')); }),
    h('div', { class: 'list-layout' }, h('div', { class: 'stack' }, items.map(item)),
      h('section', { class: 'panel totals' }, h('h3', {}, 'Alles bij elkaar'), ingredientTable(mergeComps(items.map(listComp))),
        h('div', { class: 'row' }, button('Kopieer als tekst', () => copyText(listText(items)), { kind: 'primary', ico: 'copy' }),
          button('Lijst leegmaken', async () => { if (await confirm('Lijst leegmaken', `Alle ${all.length} recepten gaan van de lijst. De recepten zelf blijven bestaan.`, 'Leegmaken', true)) attempt(model.clearList, 'De lijst is leeg.'); }, { ico: 'trash' })))));
  return { title: 'Lijst', nav: 'lijst', actions, body: box };
}
