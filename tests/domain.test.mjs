import test from 'node:test';
import assert from 'node:assert/strict';
import * as d from '../app/js/domain.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const base = { name: 'Basis', version: { ingredients: [{ name: 'Melk', grams: 500 }, { name: 'Suiker', grams: 500 }] } };
const vanille = { base_grams: 1000, ingredients: [{ name: 'Vanille', grams: 10 }, { name: 'suiker', grams: -100 }] };

test('getallen met komma, punt en onzin', () => {
  assert.equal(d.parseNum('12,5'), 12.5);
  assert.equal(d.parseNum('1.250,5'), 1250.5);
  assert.equal(d.parseNum('-3'), -3);
  for (const x of ['', 'abc', '1,2,3', '-', '.']) assert.ok(Number.isNaN(d.parseNum(x)), x);
  assert.deepEqual([2.4, 2.5, 0.3, 0, -0.2, -3.6].map(d.fmtG), ['2', '3', '<1', '0', '0', '-4']);
  assert.equal(d.fmtG(1250.4), '1250');
  assert.deepEqual(['ijsmachine', 'Ijsmachine'].map(d.tidy), ['IJsmachine', 'IJsmachine']);
  assert.equal(d.tidy(' bloem AH  t65 '), 'Bloem AH t65');
});
test('basis en recept worden opgeteld, ook negatief en hoofdletterongevoelig', () => {
  const c = d.compose(vanille, base);
  assert.equal(c.rows.length, 3);
  near(c.baseTotal, 1000); near(c.recipeTotal, -90); near(c.total, 910);
  near(d.rowSum(c.rows.find((r) => r.name === 'Suiker')), 400);
});
test('een kleinere hoeveelheid basis schaalt de basis', () => {
  near(d.compose({ ...vanille, base_grams: 250 }, base).baseTotal, 250);
});
test('portie M van een ijsrecept is inclusief basis (oude app gaf 10 g)', () => {
  const c = d.compose({ base_grams: 1000, ingredients: [{ name: 'Vanille', grams: 10 }] }, base);
  near(c.total * d.scaleFactor(c, { mode: 'portion', size: 'M', count: 1 }, {}), 1010);
});
test('portiegrootte: recept gaat voor boek, boek voor percentage', () => {
  const fixed = { mode: 'fixed', grams: { S: 600, M: 900, L: null }, pct: { S: 20, L: 50 } };
  assert.equal(d.portionGrams('S', { portions: fixed, own: { S: 111 }, total: 1000 }), 111);
  assert.equal(d.portionGrams('S', { portions: fixed, total: 1000 }), 600);
  assert.equal(d.portionGrams('L', { portions: fixed, total: 1000 }), 1350);
  assert.equal(d.portionGrams('S', { portions: fixed, own: { M: 100 }, total: 1000 }), 80);
  assert.equal(d.portionGrams('S', { total: 1000 }), 750);
  near(d.portionGrams('L', { total: 1000 }), 1100);
});
test('schalen op totaal, ingrediënt en basis', () => {
  const c = d.compose(vanille, base);
  near(d.scaleComp(c, d.scaleFactor(c, { mode: 'total', grams: 455 })).total, 455);
  near(d.scaleComp(c, d.scaleFactor(c, { mode: 'ingredient', name: 'suiker', grams: 200 })).total, 455);
  near(d.scaleComp(c, d.scaleFactor(c, { mode: 'base', grams: 500 })).baseTotal, 500);
  assert.equal(d.scaleFactor(c, { mode: 'ingredient', name: 'bestaat niet', grams: 5 }), null);
  assert.equal(d.scaleFactor(c, { mode: 'total', grams: 0 }), null);
});
test('versies: op datum, beste versie of anders nieuwste', () => {
  const v = [{ id: 'b', date: '2025-01-02' }, { id: 'a', date: '2025-01-01' }, { id: 'c', date: null }];
  assert.deepEqual(d.sortVersions(v).map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(d.bestVersion({ best_version_id: 'a' }, v).id, 'a');
  assert.equal(d.bestVersion({ best_version_id: 'weg' }, v).id, 'c');
});
test('controle: dubbel, nul en negatief', () => {
  const r = (name, raw) => ({ name, raw, grams: d.parseNum(raw) });
  const { errors, filled } = d.validateIngredients([r('Ei', '1'), r('ei', '2'), r('', ''), r('Zout', '0'), r('Suiker', '-5'), r('Melk', '-5')], ['suiker']);
  assert.equal(filled, 5);
  assert.deepEqual([...errors.keys()], [1, 3, 5]);
});
test('eenheden', () => {
  const m = d.unitMap([{ ingredient: 'zout', unit: 'snufje', grams: 0.5 }]);
  assert.equal(d.conversions('Zout', 2, m), '4 snufje');
  assert.equal(d.conversions('Meel', 2, m), '');
});
test('lijst: plus en min zijn omkeerbaar en kunnen niet op nul uitkomen', () => {
  const item = { name: 'X', number: 1, factor: 1, base_name: null, portion_grams: 100, rows: [{ name: 'Meel', base: null, recipe: 200 }] };
  item.factor = d.adjustList(item, 1, 'portie', 1); near(d.listComp(item).total, 300);
  item.factor = d.adjustList(item, 100, 'gram', -1); near(d.listComp(item).total, 200);
  assert.equal(d.adjustList(item, 500, 'gram', -1), null);
  assert.match(d.listText([item]), /Totaal ingrediënten[\s\S]*Meel +200/);
  assert.equal(d.listTotals([item, item]).all[0].grams, 400);
});
test('filteren en sorteren op score', () => {
  const items = [{ name: 'B', categories: ['Fruit'], ingredients: ['Ei'], rating: 5 }, { name: 'A', categories: [], ingredients: [], rating: 0 }];
  assert.deepEqual(d.filterRecipes(items).map((i) => i.name), ['A', 'B']);
  assert.deepEqual(d.filterRecipes(items, { sort: 'high' }).map((i) => i.name), ['B', 'A']);
  assert.equal(d.filterRecipes(items, { category: 'fruit', ingredient: 'ei' }).length, 1);
});

test('getallen met een punt als duizendteken', () => {
  assert.deepEqual(['1.000', '12.500', '1.250,5', '1,250.5', '0.125', '12.5', '12,5', '1,125'].map(d.parseNum), [1000, 12500, 1250.5, 1250.5, 0.125, 12.5, 12.5, 1.125]);
});

test('eenheden: mL heel, de rest op kwarten', () => {
  assert.deepEqual([0.05, 0.3, 0.5, 0.7, 0.9, 1.24, 2.5, -0.5].map((n) => d.fmtUnit(n, 'el')), ['<¼', '¼', '½', '¾', '1', '1¼', '2½', '-½']);
  assert.equal(d.fmtUnit(249.6, 'mL'), '250');
});
test('bereiding: oven, eigen invulling en oude lijstregels', () => {
  assert.equal(d.prepLine({ temp: 180, minutes: 20 }), 'Oven: Temperatuur 180 °C, Tijd 20 min');
  assert.equal(d.prepLine({ label: 'IJsmachine', temp: -5, minutes: 35, text: 'voorkoelen' }), 'IJsmachine: Temperatuur -5 °C, Tijd 35 min, Toelichting voorkoelen');
  assert.equal(d.prepLine({ label: 'Koelkast', items: [{ name: 'Rusttijd', value: 'een nacht' }, { name: 'Leeg', value: '' }] }), 'Koelkast: Rusttijd een nacht');
  assert.deepEqual(d.prepDefaults('oven', { mode: 'oven', label: '' }), ['Temperatuur', 'Tijd']);
  assert.deepEqual(d.prepDefaults('custom', { mode: 'custom', items: ['Draaitijd'] }), ['Draaitijd']);
  assert.equal(d.prepLine(null), '');
  const comp = d.compose({ ingredients: [{ name: 'Meel', grams: 10 }] });
  const text = (oven) => d.recipeText({ name: 'x', number: 1, count: 1, comp, oven, steps: [], notes: '' });
  assert.match(text('180 °C'), /Oven: 180 °C/); assert.match(text('Pan: 5 min'), /\nPan: 5 min/);
});

test('hoofdletter aan het begin van een zin', () => {
  const type = (text) => [...text].reduce((t, c) => t + d.sentenceCase(t, c), '');
  assert.equal(type('meng alles. bak 25 min. zonder deksel! klaar?\nijs erbij, ca. twee bollen'), 'Meng alles. Bak 25 min. zonder deksel! Klaar?\nIJs erbij, ca. twee bollen');
  assert.equal(type('1.5 liter'), '1.5 liter');
});

test('afronden na omrekenen', () => {
  assert.deepEqual([773.133, 2.5, -2.5, 0.4, 0.01, 0].map((n) => d.roundAmount(n)), [773, 3, -3, 0.4, 0.1, 0]);
  assert.deepEqual([1.67, 0.05, 2].map((n) => d.roundAmount(n, 'stuks')), [1.75, 0.25, 2]);
  assert.equal(d.roundAmount(12.4, 'mL'), 12);
});
test('eenheid aanpassen: aantal of gram blijft gelijk', () => {
  const ei = { name: 'Ei', unit: 'stuks', amount: 2, grams: 120 };
  assert.deepEqual(d.applyUnit(ei, 60, 53, 'amount'), { ...ei, grams: 106 });
  assert.deepEqual(d.applyUnit(ei, 60, 48, 'grams'), { ...ei, amount: 2.5 });
  assert.deepEqual(d.applyUnit({ name: 'Ei', unit: 'stuks', grams: 159 }, 53, 60, 'amount'), { name: 'Ei', unit: 'stuks', grams: 180, amount: 3 }); // ouder recept
  assert.equal(d.amountOf({ ...ei, amount: 9 }, 60), 2); // gram is leidend als ze niet kloppen
  assert.equal(d.amountOf(ei, null), 2);
});

test('filteren op basisrecept', () => {
  const item = (id, base, is_base = false) => ({ recipe: { id, is_base }, name: id, categories: [], ingredients: [], rating: 0, base });
  const items = [item('Vanille', 'room'), item('Mango', 'sorbet'), item('Los', null), item('room', null, true)];
  const names = (base) => d.filterRecipes(items, { base }).map((i) => i.name);
  assert.deepEqual(names('room'), ['room', 'Vanille']); // het basisrecept zelf hoort erbij
  assert.deepEqual(names('geen'), ['Los']);
  assert.equal(names('').length, 4);
});

test('standaardporties op de cover van een boek', () => {
  const text = (p) => d.portionSummary(p).map((x) => x.join(' ')).join(', ');
  assert.equal(text({ mode: 'fixed', grams: { S: 500, M: 1000, L: 1500 }, pct: { S: 25, L: 10 } }), 'S 500 g, M 1000 g, L 1500 g');
  assert.equal(text({ mode: 'fixed', grams: { S: null, M: 1000, L: null }, pct: { S: 25, L: 10 } }), 'S 750 g, M 1000 g, L 1100 g');
  assert.equal(text({ mode: 'percent', grams: {}, pct: { S: 12.5, L: 0 } }), 'S -12,5%, M 100%, L 100%');
});
