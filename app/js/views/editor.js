// Recept aanmaken, aanpassen, als nieuwe versie opslaan, hernoemen of kopiëren.
import { h, button, iconButton, go, toast, dialog, field, input, number, suffix, select, segmented, help, icon, fill, textarea, toggle, sortable, choose, confirm, stars, attempt } from '../ui.js';
import { UNITS, SIZES, SIZE_LABELS, parseNum, fmtInput, fmtG, roundAmount, amountOf, tidy, key, today, sumGrams, compose, scaleFactor, portionGrams, validateIngredients, unitMap, prepLabel, isOven, prepItems, prepDefaults } from '../domain.js';
import * as model from '../model.js';
import * as store from '../store.js';
import { ingredientTable, prepRows, askUnit } from './shared.js';
import { setVersion } from './book.js';

export function editorView(bookId, recipeId, versionId) {
  const book = store.get('books', bookId);
  if (!book || !model.isMine(book)) return null;
  const isNew = recipeId === 'nieuw' || recipeId === 'nieuwe-basis';
  const recipe = isNew ? model.emptyRecipe(bookId, recipeId === 'nieuwe-basis') : store.get('recipes', recipeId);
  if (!recipe || !model.isMine(recipe)) return null;
  const versions = isNew ? [] : model.versionsOf(recipe.id);
  const original = versions.find((v) => v.id === versionId) || model.best(recipe);
  const v = structuredClone(original || model.emptyVersion(recipe.id, today()));
  const bases = model.basesOf(bookId).filter((r) => r.id !== recipe.id);
  if (isNew && !recipe.is_base && book.use_base && bases.length) { v.base_recipe_id = bases[0].id; v.base_grams = 1000; }
  const guard = { dirty: false };
  const touch = () => { guard.dirty = true; };
  const factors = unitMap(model.myUnits());
  const factorFor = (name, unit) => factors.get(key(name))?.find((u) => u.unit === unit)?.grams ?? null;

  // ---------- algemene velden ----------
  const name = input({ value: recipe.name, maxlength: 120, placeholder: recipe.is_base ? 'Bijvoorbeeld Roombasis' : 'Bijvoorbeeld Vanille' });
  const date = h('input', { type: 'date', value: v.date || '' });
  const notes = textarea({ value: v.notes, maxlength: 20000, rows: 3 });
  // ---------- bereiding: oven, eigen invulling of geen ----------
  const prepName = input({ value: v.oven && !isOven(v.oven) ? prepLabel(v.oven) : book.prep?.label || '', maxlength: 40, placeholder: 'Bijvoorbeeld IJsmachine' });
  let prepMode = v.oven ? (isOven(v.oven) ? 'oven' : 'custom') : book.prep?.mode || 'oven';
  const blankRows = (mode) => prepDefaults(mode, book.prep).map((n) => ({ name: n }));
  const prep = prepRows(v.oven ? prepItems(v.oven) : blankRows(prepMode), { onchange: touch });
  const prepNameField = field('Naam van de bereiding', prepName);
  const prepFields = h('div', { class: 'stack' }, prepNameField, prep.el);
  const drawPrep = () => { prepFields.hidden = prepMode === 'none'; prepNameField.hidden = prepMode !== 'custom'; };
  const prepSelect = select([['oven', 'Oven'], ['custom', 'Eigen invulling'], ['none', 'Geen']], prepMode, (m) => {
    prepMode = m;
    if (m !== 'none' && !prep.rows().some((r) => r.value)) prep.set(blankRows(m)); // nog niets ingevuld
    drawPrep();
  });
  drawPrep();

  // ---------- categorieën ----------
  let cats = [...(recipe.categories || [])];
  const catBox = h('div', { class: 'chips' });
  const catInput = input({ placeholder: 'Nieuwe categorie', maxlength: 60, 'aria-label': 'Nieuwe categorie', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addCat(); } } });
  const drawCats = () => fill(catBox, [...new Map([...model.categoriesOf(bookId), ...cats].map((c) => [key(c), c])).values()].map((c) => {
    const on = cats.some((x) => key(x) === key(c));
    return h('button', { type: 'button', class: 'chip pick', 'aria-pressed': String(on), onclick: () => { cats = on ? cats.filter((x) => key(x) !== key(c)) : [...cats, c]; touch(); drawCats(); } }, on && icon('check'), c);
  }));
  const addCat = () => { const c = tidy(catInput.value).replace(/,/g, ''); if (c && !cats.some((x) => key(x) === key(c))) cats.push(c); catInput.value = ''; touch(); drawCats(); };
  drawCats();

  // ---------- ingrediënten ----------
  const rowsBox = h('div', { class: 'ing-rows' });
  const preview = h('div', { class: 'preview' });
  const rowOf = new WeakMap();
  const rows = () => [...rowsBox.children].map((el) => rowOf.get(el));
  const gramsOf = (r) => { const n = parseNum(r.amount.value); return r.unit.value === 'gram' ? n : n * parseNum(r.factor.value); };
  function ingredientRow(ing = null) {
    const inUnit = ing?.unit && ing.unit !== 'gram';
    const known = inUnit ? factorFor(ing.name, ing.unit) ?? (ing.amount && ing.grams / ing.amount > 0 ? ing.grams / ing.amount : null) : null;
    const unitNow = known ? ing.unit : 'gram';
    const r = {};
    r.name = input({ value: ing?.name || '', list: 'ingredienten', placeholder: 'Ingrediënt', 'aria-label': 'Ingrediënt', maxlength: 120, onchange: () => { if (r.unit.value !== 'gram' && !r.factor.value) { r.factor.value = fmtInput(factorFor(r.name.value, r.unit.value)); convert(); } drawPreview(); } });
    r.amount = number({ value: ing ? fmtInput(known ? amountOf(ing, known) : ing.grams) : '', placeholder: '0', 'aria-label': 'Hoeveelheid', oninput: () => { r.hold = null; drawPreview(); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addRow(el); } } });
    r.factor = number({ value: fmtInput(known), 'aria-label': 'Gram per eenheid', oninput: () => { convert(); drawPreview(); } });
    // Na het kiezen van een andere eenheid blijft het gewicht gelijk: 100 gram wordt meteen 2 stuks.
    // r.hold onthoudt wat er stond, tot de hoeveelheid zelf wordt aangepast.
    const convert = () => {
      const u = r.unit.value; const f = u === 'gram' ? 1 : parseNum(r.factor.value);
      if (r.hold && f > 0) r.amount.value = u === r.hold.unit ? r.hold.text : fmtInput(roundAmount(r.hold.grams / f, u));
    };
    r.unit = select(UNITS, unitNow, (u) => {
      if (!r.hold && Number.isFinite(r.grams)) r.hold = { grams: r.grams, text: r.amount.value, unit: r.unitWas };
      r.unitWas = u;
      r.factor.value = u === 'gram' ? '' : fmtInput(factorFor(r.name.value, u));
      convert(); drawPreview();
    }, { 'aria-label': 'Eenheid' });
    r.equals = h('span', {});
    r.unitText = h('span', {});
    r.unitWas = unitNow;
    r.undo = h('button', { type: 'button', class: 'link', onclick: () => { r.amount.value = r.hold.text; r.hold = null; touch(); drawPreview(); } });
    r.factorLine = h('div', { class: 'factor-line', hidden: unitNow === 'gram' }, r.unitText, r.factor, 'gram', r.equals, r.undo);
    if (ing) r.saved = { name: ing.name, grams: ing.grams, amount: r.amount.value, unit: unitNow, factor: r.factor.value };
    r.error = h('p', { class: 'error-text' });
    const el = h('div', { class: 'ing-row' }, h('button', { type: 'button', class: 'grip', 'aria-label': 'Versleep, of gebruik pijl omhoog en omlaag' }, icon('grip')), r.name, r.amount, r.unit,
      iconButton('close', 'Ingrediënt verwijderen', () => { el.remove(); touch(); if (!rowsBox.children.length) addRow(); drawPreview(); }), r.factorLine, r.error);
    rowOf.set(el, r);
    return el;
  }
  function addRow(after = null) { const el = ingredientRow(); if (after) after.after(el); else rowsBox.append(el); rowOf.get(el).name.focus(); }

  // ---------- basis ----------
  const baseGrams = number({ value: fmtInput(v.base_grams ?? 1000), 'aria-label': 'Hoeveelheid basis', oninput: () => drawPreview() });
  const baseGramsField = field('Hoeveelheid basis', suffix(baseGrams, 'g'), { hint: 'Zoveel basis hoort bij de hoeveelheden hieronder.' });
  const baseOptions = [['', 'Geen basis'], ...bases.map((b) => [b.id, b.name])];
  if (v.base_recipe_id && !bases.some((b) => b.id === v.base_recipe_id)) {
    const old = store.get('recipes', v.base_recipe_id);
    if (old) baseOptions.push([old.id, `${old.name} (gearchiveerd)`]);
  }
  const baseSelect = select(baseOptions, v.base_recipe_id || '', (x) => { v.base_recipe_id = x || null; drawPreview(); });
  const currentBase = () => (v.base_recipe_id ? model.baseFor(v) : null);

  let currentComp = null;
  function drawPreview() {
    const list = rows().map((r) => {
      r.grams = gramsOf(r);
      const isUnit = r.unit.value !== 'gram';
      r.factorLine.hidden = !isUnit;
      r.unitText.textContent = `1 ${r.unit.value} =`;
      r.equals.textContent = isUnit && Number.isFinite(r.grams) ? `samen ${fmtG(r.grams)} g` : isUnit && r.hold ? `${fmtG(r.hold.grams)} g wordt daarna omgerekend` : '';
      r.undo.hidden = !(isUnit && r.hold?.unit === 'gram' && r.amount.value !== r.hold.text && Number.isFinite(r.grams));
      r.undo.textContent = r.hold ? `Ik bedoel ${r.hold.text} ${r.unit.value}` : '';
      return { name: tidy(r.name.value), grams: r.grams };
    }).filter((r) => r.name && Number.isFinite(r.grams));
    const base = currentBase();
    baseGramsField.hidden = !v.base_recipe_id;
    currentComp = compose({ ingredients: list, base_grams: parseNum(baseGrams.value) || 0 }, base, recipe.is_base);
    fill(preview, base && list.length ? h('details', { open: preview.querySelector('details')?.open ?? true }, h('summary', {}, 'Basis, recept en som'), ingredientTable(currentComp))
      : h('p', { class: 'total-line' }, h('span', {}, base ? 'Totaal met basis' : 'Totaal'), h('strong', {}, `${fmtG(currentComp.total)} g`)));
    drawPortionHints();
  }

  // ---------- porties ----------
  const own = Object.fromEntries(SIZES.map((s) => [s, number({ value: fmtInput(v.portions?.[s]), 'aria-label': `${SIZE_LABELS[s]} in gram`, oninput: () => drawPortionHints() })]));
  const readOwn = () => Object.fromEntries(SIZES.map((s) => [s, own[s].value.trim() ? parseNum(own[s].value) : null]));
  function drawPortionHints() {
    const o = readOwn();
    SIZES.forEach((s) => { own[s].placeholder = fmtG(portionGrams(s, { portions: book.portions, own: { ...o, [s]: null }, total: currentComp?.total || 0 })); });
  }

  // ---------- omrekenen ----------
  async function scaleRows() {
    drawPreview();
    let mode = 'total'; const amount = number(); const error = h('p', { class: 'error-text', role: 'alert' });
    const ing = select(currentComp.rows.map((r) => r.name)); const box = h('div', { class: 'stack' });
    const hasBase = !recipe.is_base && currentComp.baseTotal > 0;
    const factor = await dialog('Hoeveelheden omrekenen', (close) => {
      const draw = () => fill(box, segmented('Omrekenen op', [['total', 'Totaal'], ['ingredient', 'Ingrediënt'], hasBase && ['base', 'Basis']].filter(Boolean), mode, (m) => { mode = m; draw(); }),
        mode === 'ingredient' && field('Ingrediënt', ing), field('Nieuwe hoeveelheid', suffix(amount, 'g')));
      draw();
      return h('form', { novalidate: true, onsubmit: (e) => {
        e.preventDefault();
        const f = scaleFactor(currentComp, { mode, name: ing.value, grams: parseNum(amount.value) });
        if (f) close(f); else error.textContent = 'Vul een hoeveelheid boven 0 in.';
      } }, h('p', { class: 'hint' }, 'Rekent alle ingevulde hoeveelheden om. Zo leg je het recept vast in een andere maat.'), box, error,
      h('div', { class: 'row end' }, button('Annuleren', () => close()), button('Omrekenen', null, { kind: 'primary', type: 'submit' })));
    });
    if (!factor) return;
    const unitOf = new Map(rows().map((r) => [r.amount, r.unit.value]));
    const els = [...unitOf.keys(), ...(v.base_recipe_id ? [baseGrams] : [])];
    const total = (scaling?.factor || 1) * factor;
    rows().forEach((r) => { r.hold = null; });
    scaling = { factor: total, values: new Map(els.map((el) => {
      const old = scaling?.values.get(el); const original = old && old.after === el.value ? old.before : null;
      const n = parseNum(el.value); const before = original ?? (Number.isFinite(n) ? fmtInput(n / (scaling?.factor || 1)) : el.value);
      // Rekent vanaf de oorspronkelijke waarde, zodat afronden zich niet opstapelt.
      if (Number.isFinite(n)) el.value = fmtInput(roundAmount(parseNum(before) * total, unitOf.get(el)));
      return [el, { before, after: el.value }];
    })) };
    resetButton.hidden = false; touch(); drawPreview();
    toast('De hoeveelheden zijn omgerekend.');
  }
  // Terug naar de hoeveelheden van vóór het omrekenen; wat daarna is getypt, rekent mee terug.
  let scaling = null;
  const resetButton = button('Herstellen', () => {
    [...rows().map((r) => r.amount), baseGrams].forEach((el) => {
      const saved = scaling.values.get(el); const n = parseNum(el.value);
      if (saved && saved.after === el.value) el.value = saved.before;
      else if (Number.isFinite(n) && (saved || el !== baseGrams)) el.value = fmtInput(n / scaling.factor);
    });
    rows().forEach((r) => { r.hold = null; });
    scaling = null; resetButton.hidden = true; touch(); drawPreview(); toast('De oude hoeveelheden zijn terug.');
  }, { kind: 'small', ico: 'restore' });
  resetButton.hidden = true;

  // ---------- stappenplan ----------
  const stepBox = h('ol', { class: 'step-rows' });
  function stepRow(text = '') {
    const area = textarea({ value: text, rows: 1, maxlength: 2000, 'aria-label': 'Stap', placeholder: 'Beschrijf deze stap',
      onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const n = stepRow(); el.after(n); n.querySelector('textarea').focus(); touch(); } },
      onpaste: (e) => {
        const lines = e.clipboardData.getData('text').split(/\r?\n/).map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
        if (lines.length < 2) return;
        e.preventDefault(); touch();
        let last = el; if (!area.value.trim()) area.value = lines.shift();
        lines.forEach((l) => { const n = stepRow(l); last.after(n); last = n; });
        area.dispatchEvent(new Event('input', { bubbles: true }));
      } });
    const el = h('li', { class: 'step-row' }, h('button', { type: 'button', class: 'grip', 'aria-label': 'Versleep, of gebruik pijl omhoog en omlaag' }, icon('grip')), area,
      iconButton('close', 'Stap verwijderen', () => { el.remove(); touch(); }));
    return el;
  }
  v.steps.forEach((s) => stepBox.append(stepRow(s)));
  sortable(stepBox, touch); sortable(rowsBox, () => { touch(); drawPreview(); });

  // ---------- beoordeling ----------
  let rating = v.rating || 0; let isBest = isNew || recipe.best_version_id === v.id;
  const starBox = h('div', { class: 'big-stars' });
  const drawStars = () => fill(starBox, stars(rating, { empty: true }), h('output', {}, rating ? String(rating).replace('.', ',') : 'Geen score'));
  drawStars();

  // ---------- opslaan ----------
  const error = h('p', { class: 'error-text', role: 'alert' });
  function collect() {
    const stop = (el, text) => {
      // De balk kan achter het toetsenbord zitten: toon de melding ook bij het veld.
      if (el && matchMedia('(pointer: coarse)').matches) (el.closest('.field, .prep-row, .ing-row') || el).append(h('p', { class: 'error-text field-error' }, text));
      el?.focus(); throw new Error(text);
    };
    const title = tidy(name.value);
    if (!title) stop(name, 'Vul een naam in.');
    drawPreview();
    const list = rows();
    const base = currentBase();
    const { errors, filled } = validateIngredients(list.map((r) => ({ name: r.name.value.trim(), raw: r.amount.value.trim(), grams: r.grams })), base ? base.version.ingredients.map((i) => i.name) : []);
    list.forEach((r, i) => {
      if (Number.isFinite(parseNum(r.amount.value)) && r.name.value.trim() && r.unit.value !== 'gram' && !(parseNum(r.factor.value) > 0)) errors.set(i, `Vul in hoeveel gram 1 ${r.unit.value} is.`);
      r.error.textContent = errors.get(i) || '';
    });
    if (errors.size) { const [i] = errors.keys(); stop(/Vul in hoeveel gram/.test(errors.get(i)) ? list[i].factor : /ingrediënt in|dubbel/.test(errors.get(i)) ? list[i].name : list[i].amount, 'Controleer de ingrediënten.'); }
    if (!filled && !v.base_recipe_id) stop(list[0]?.name, 'Voeg minstens één ingrediënt toe.');
    if (v.base_recipe_id && !(parseNum(baseGrams.value) > 0)) stop(baseGrams, 'Vul in hoeveel basis je gebruikt.');
    if (!(currentComp.total > 0)) stop(list[0]?.amount, 'Het totaalgewicht moet boven 0 liggen.');
    const portions = readOwn();
    for (const s of SIZES) if (portions[s] !== null && !(portions[s] > 0)) stop(own[s], `Vul bij ${SIZE_LABELS[s]} een gewicht boven 0 in, of laat het leeg.`);
    let oven = null;
    if (prepMode !== 'none') {
      const preset = blankRows(prepMode).map((r) => key(r.name));
      const items = [];
      for (const r of prep.rows()) {
        if (r.value && !r.name) stop(r.nameEl, 'Vul in waar het om gaat, bijvoorbeeld Temperatuur.');
        if (r.name && !r.value && !preset.includes(key(r.name))) stop(r.valueEl, `Vul bij ${r.name} een hoeveelheid of omschrijving in, of verwijder de regel.`);
        if (r.value) items.push({ name: r.name, value: r.value });
      }
      if (items.length) oven = { label: prepMode === 'custom' ? tidy(prepName.value) || 'Bereiding' : 'Oven', items };
    }
    if (catInput.value.trim()) addCat();
    const names = new Map(model.ingredientNames().map((n) => [key(n), n]));
    const kept = list.filter((r) => r.name.value.trim());
    const ingredients = kept.map((r) => {
      const unit = r.unit.value; const s = r.saved;
      const same = s && s.unit === unit && s.amount === r.amount.value && s.factor === r.factor.value; // niets gewijzigd: exacte waarde houden
      return { name: names.get(key(r.name.value)) || tidy(r.name.value), grams: same ? s.grams : Math.round(r.grams * 1e6) / 1e6,
        ...(unit !== 'gram' && { unit, amount: parseNum(r.amount.value) }) };
    });
    return { title,
      version: { ...v, date: date.value || null, ingredients, base_grams: v.base_recipe_id ? parseNum(baseGrams.value) : null, notes: notes.value.trim(), rating,
        steps: [...stepBox.querySelectorAll('textarea')].map((t) => t.value.trim()).filter(Boolean),
        oven, portions: SIZES.some((s) => portions[s]) ? portions : null },
      unitRows: kept.filter((r) => r.unit.value !== 'gram').map((r) => {
        const now = model.unitGrams(r.name.value, r.unit.value); // onaangeraakt veld: exacte waarde, geen afronding
        return { ingredient: r.name.value, unit: r.unit.value, grams: now != null && fmtInput(now) === r.factor.value ? now : parseNum(r.factor.value) };
      }) };
  }
  async function save(e) {
    e.preventDefault(); error.textContent = ''; e.currentTarget.querySelectorAll('.field-error').forEach((x) => x.remove());
    let data;
    try { data = collect(); } catch (x) { error.textContent = x.message; return; }
    const same = model.findRecipe(bookId, data.title, recipe.is_base);
    const taken = same && same.id !== recipe.id ? same : null;
    let mode = 'new';
    if (isNew) {
      if (taken && !(await confirm(`${taken.name} bestaat al`, `Wil je dit opslaan als nieuwe versie van ${taken.name}${taken.archived_at ? '? Het recept komt dan terug uit het archief.' : '?'}`, 'Opslaan als versie'))) return;
    } else if (key(data.title) !== key(recipe.name)) {
      const number_ = versions.findIndex((x) => x.id === v.id) + 1;
      const toOther = taken ? `Wordt een versie van het bestaande recept ${taken.name}.` : 'Wordt een nieuw recept.';
      mode = await choose('De naam is gewijzigd', `Van "${recipe.name}" naar "${data.title}". Wat wil je doen?`, [
        !taken && { value: 'rename', label: 'Het recept hernoemen', text: versions.length > 1 ? `Alle ${versions.length} versies krijgen de nieuwe naam.` : 'Het recept krijgt de nieuwe naam.' },
        versions.length > 1 && { value: 'move', label: `Alleen versie ${number_} verplaatsen`, text: `${toOther} De andere versies blijven staan.` },
        { value: 'copy', label: 'Kopie maken', text: `${toOther} Het origineel blijft ongewijzigd.` },
      ].filter(Boolean));
      if (!mode) return;
    } else {
      mode = await choose('Hoe wil je opslaan?', null, [
        { value: 'version', label: 'Als nieuwe versie', text: 'De huidige versie blijft bewaard, zodat je kunt vergelijken.' },
        { value: 'edit', label: 'Deze versie aanpassen', text: 'Overschrijft de versie die je hebt geopend.' }]);
      if (!mode) return;
      if (mode === 'version' && data.version.date === original.date) data.version.date = today();
    }
    // Ander gewicht per eenheid: ook andere recepten kunnen in die eenheid zijn ingevoerd.
    const unitChanges = [];
    for (const u of data.unitRows) {
      const from = model.unitGrams(u.ingredient, u.unit);
      if (from != null && fmtInput(from) === fmtInput(u.grams)) continue;
      const c = { ingredient: u.ingredient, unit: u.unit, from, to: u.grams };
      c.keep = await askUnit(c, { skip: isNew || mode === 'version' || mode === 'copy' ? null : v.id });
      if (!c.keep) return;
      unitChanges.push(c);
    }
    guard.dirty = false;
    const r = await attempt(() => model.saveEdit({ mode, recipe: store.get('recipes', recipe.id) || recipe, version: data.version, name: data.title, categories: cats, isBest, unitRows: data.unitRows, unitChanges }), `${data.title} is opgeslagen.`);
    if (!r) { guard.dirty = true; return; }
    setVersion(r.recipe.id, r.version.id);
    go(`boek/${bookId}/${r.recipe.id}`);
  }

  const back = isNew ? `boek/${bookId}` : `boek/${bookId}/${recipe.id}`;
  const body = h('form', { class: 'form editor', novalidate: true, onsubmit: save, oninput: touch },
    h('datalist', { id: 'ingredienten' }, model.ingredientNames().map((n) => h('option', { value: n }))),
    h('section', { class: 'panel' }, h('div', { class: 'cols' }, field('Naam', name), field('Datum', date)),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Categorieën'), catBox, h('div', { class: 'row' }, catInput, button('Toevoegen', addCat, { kind: 'small' })))),
    h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Ingrediënten'),
      help('Ingrediënten', 'Vul per regel een ingrediënt en een hoeveelheid in. Komma\'s mogen, bijvoorbeeld 2,5.',
        'Kies je een andere eenheid dan gram, dan vraagt de app eenmalig hoeveel gram dat is. Daarna rekent de app dit overal voor je om.',
        'Gebruik je een basis, vul dan alleen in wat erbij komt. Een negatieve hoeveelheid haalt iets van de basis af, bijvoorbeeld -100 suiker.'),
      h('div', { class: 'row end' }, resetButton, button('Omrekenen', scaleRows, { kind: 'small', ico: 'scale' }))),
    !recipe.is_base && (book.use_base || v.base_recipe_id) && h('div', { class: 'cols' }, field('Basis', baseSelect, { hint: bases.length ? null : 'Er zijn nog geen basisrecepten in dit boek.' }), baseGramsField),
    rowsBox, button('Ingrediënt toevoegen', () => addRow(), { ico: 'plus' }), preview),
    h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Stappenplan'), help('Stappenplan', 'De stappen worden vanzelf genummerd. Versleep een stap aan de puntjes om de volgorde te veranderen.', 'Met Enter maak je een nieuwe stap. Je kunt ook een heel stappenplan plakken: elke regel wordt een stap.')),
      stepBox, button('Stap toevoegen', () => { const s = stepRow(); stepBox.append(s); s.querySelector('textarea').focus(); touch(); }, { ico: 'plus' })),
    h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Bereiding en notities'), help('Bereiding', 'Kies Oven, Geen, of Eigen invulling met een eigen naam zoals IJsmachine, Koelkast of Pan.', 'Per regel vul je links in waar het om gaat, bijvoorbeeld Temperatuur, en rechts de hoeveelheid of omschrijving. Voeg zoveel regels toe als je wilt. Regels die je leeg laat, worden niet bewaard.', 'De standaardkeuze en standaardregels stel je in bij het receptenboek.')), h('div', { class: 'stack' }, field('Bereiding', prepSelect), prepFields, field('Notities', notes))),
    h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Eigen portiegroottes'), help('Eigen portiegroottes', 'Niet verplicht. Laat je dit leeg, dan gelden de maten van het receptenboek; die zie je grijs in de velden.', 'Vul je alleen Middel in, dan rekent de app klein en groot met de percentages van het boek.')),
      h('div', { class: 'cols three' }, SIZES.map((s) => field(SIZE_LABELS[s], suffix(own[s], 'g'))))),
    h('section', { class: 'panel' }, h('h3', {}, 'Beoordeling van deze versie'), starBox,
      h('input', { type: 'range', min: 0, max: 5, step: 0.1, value: rating, 'aria-label': 'Score van 0 tot 5', oninput: (e) => { rating = Number(e.target.value); drawStars(); } }),
      toggle('Beste versie', isBest, (x) => { isBest = x; }, help('Beste versie', 'De beste versie opent als eerste en telt voor de score. Bij een basisrecept rekenen alle recepten met de beste versie.', 'Is er geen beste versie gekozen, dan gebruikt de app de nieuwste.'))),
    h('div', { class: 'save-bar' }, error, h('div', { class: 'row end' }, button('Annuleren', () => go(back)), button('Opslaan', null, { kind: 'primary', type: 'submit' }))));
  v.ingredients.forEach((i) => rowsBox.append(ingredientRow(i)));
  if (!v.ingredients.length) rowsBox.append(ingredientRow());
  drawPreview();
  return { title: isNew ? (recipe.is_base ? 'Nieuw basisrecept' : 'Nieuw recept') : `${recipe.name} bewerken`, back, nav: 'boeken', live: false, guard, body };
}
