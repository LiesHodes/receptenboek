// Bewerkingen op receptenboeken: alles wat meer is dan één rij lezen of schrijven.
import * as store from './store.js';
import {
  key, tidy, sortVersions, bestVersion, compose, uniqueNames, DEFAULT_PORTIONS, unitMap, applyUnit, amountOf, prepLine, prepItems,
} from './domain.js';

export const newId = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const mine = (r) => r.owner === store.me();
const byName = (a, b) => a.name.localeCompare(b.name, 'nl');

// ---------- lezen ----------
export const books = ({ archived = false } = {}) => store.all('books').filter((b) => mine(b) && !!b.archived_at === archived).sort(byName);
export const recipesOf = (bookId, { archived = false } = {}) => store.all('recipes')
  .filter((r) => r.book_id === bookId && !!r.archived_at === archived).sort(byName);
export const allRecipesOf = (bookId) => store.all('recipes').filter((r) => r.book_id === bookId);
export const basesOf = (bookId) => recipesOf(bookId).filter((r) => r.is_base);
export const versionsOf = (recipeId) => sortVersions(store.all('recipe_versions').filter((v) => v.recipe_id === recipeId));
export const best = (recipe) => bestVersion(recipe, versionsOf(recipe.id));
export const isMine = mine;

export function baseFor(version) {
  const recipe = version.base_recipe_id && store.get('recipes', version.base_recipe_id);
  const v = recipe && best(recipe);
  return v ? { name: recipe.name, recipe, version: v, number: versionsOf(recipe.id).indexOf(v) + 1 } : null;
}
export const compFor = (recipe, version) => compose(version, baseFor(version), recipe.is_base);

export const categoriesOf = (bookId) => uniqueNames([
  ...(store.get('books', bookId)?.categories || []),
  ...allRecipesOf(bookId).flatMap((r) => r.categories || []),
]);
/** Voorstellen bij het typen: alleen uit het eigen account, niet uit wat anderen met je delen. */
export const ingredientNames = () => uniqueNames([
  ...store.all('recipe_versions').filter(mine).flatMap((v) => v.ingredients.map((i) => i.name)),
  ...myUnits().map((u) => u.ingredient),
]);
/** Gegevens om op te filteren; het ingrediëntenfilter kijkt naar alle versies en hun basis. */
export function filterItems(recipes) {
  return recipes.map((recipe) => {
    const versions = versionsOf(recipe.id);
    return {
      recipe, name: recipe.name, categories: recipe.categories || [],
      rating: bestVersion(recipe, versions)?.rating || 0,
      base: best(recipe)?.base_recipe_id || null,
      ingredients: uniqueNames(versions.flatMap((v) => compose(v, baseFor(v), recipe.is_base).rows.map((r) => r.name))),
    };
  });
}
/** Bij een gedeeld recept gelden de eenheden van de eigenaar, zodat 2 stuks daar ook 2 stuks blijft. */
export const units = (owner = store.me()) => unitMap([...store.all('units').filter((u) => u.owner === owner), ...myUnits()]);
export const myUnits = () => store.all('units').filter(mine);

export const usersOfBase = (recipeId) => {
  const ids = new Set(store.all('recipe_versions').filter((v) => v.base_recipe_id === recipeId).map((v) => v.recipe_id));
  return [...ids].map((id) => store.get('recipes', id)).filter(Boolean);
};

// ---------- boeken ----------
export const emptyBook = () => ({
  id: newId(), owner: store.me(), name: '', description: '', info: '', use_base: false, color: 'petrol',
  portions: structuredClone(DEFAULT_PORTIONS), prep: { mode: 'oven', label: '', items: ['Temperatuur', 'Tijd'] }, categories: [], archived_at: null, created_at: now(),
});
export const put = (table, row) => store.write([{ table, row }]);
export const archive = (table, row) => put(table, { ...row, archived_at: now() });
export const restore = (table, row) => put(table, { ...row, archived_at: null });

export function deleteBook(book) {
  const recipes = allRecipesOf(book.id);
  return store.write([
    ...recipes.flatMap((r) => versionsOf(r.id).map((v) => ({ table: 'recipe_versions', id: v.id }))),
    ...recipes.filter((r) => !r.is_base).map((r) => ({ table: 'recipes', id: r.id })),
    ...recipes.filter((r) => r.is_base).map((r) => ({ table: 'recipes', id: r.id })),
    { table: 'books', id: book.id },
  ]);
}

// ---------- recepten ----------
export const emptyRecipe = (bookId, isBase = false) => ({
  id: newId(), owner: store.me(), book_id: bookId, name: '', is_base: isBase, categories: [],
  best_version_id: null, archived_at: null, created_at: now(),
});
export const emptyVersion = (recipeId, date) => ({
  id: newId(), owner: store.me(), recipe_id: recipeId, date, base_recipe_id: null, base_grams: null,
  ingredients: [], steps: [], notes: '', oven: null, portions: null, rating: 0, created_at: now(),
});
export const findRecipe = (bookId, name, isBase) => allRecipesOf(bookId)
  .find((r) => key(r.name) === key(name) && r.is_base === isBase) || null;

export function deleteRecipe(recipe) {
  return store.write([
    ...versionsOf(recipe.id).map((v) => ({ table: 'recipe_versions', id: v.id })),
    { table: 'recipes', id: recipe.id },
  ]);
}
export function deleteVersion(recipe, version) {
  const ops = [{ table: 'recipe_versions', id: version.id }];
  if (recipe.best_version_id === version.id) ops.push({ table: 'recipes', row: { ...recipe, best_version_id: null } });
  return store.write(ops);
}

/**
 * Slaat het resultaat van het bewerkscherm op.
 * mode: 'new' (nieuw recept), 'edit' (deze versie), 'version' (nieuwe versie),
 *       'rename' (hele recept hernoemen + deze versie), 'move' (alleen deze versie), 'copy' (kopie onder nieuwe naam)
 * Geeft {recipe, version} terug.
 */
export async function saveEdit({ mode, recipe, version, name, categories, isBest, unitRows = [], unitChanges = [] }) {
  const ops = [...unitOps(unitRows), ...unitVersionOps(unitChanges, mode === 'edit' || mode === 'rename' || mode === 'move' ? version.id : null)];
  const existing = findRecipe(recipe.book_id, name, recipe.is_base);
  const other = existing && existing.id !== recipe.id ? existing : null;
  let target = recipe;
  let v = version;

  if (mode === 'version' || mode === 'copy') v = { ...version, id: newId(), created_at: now() };
  if (mode === 'new' || mode === 'copy' || mode === 'move') {
    target = other || (mode === 'new' ? { ...recipe } : { ...emptyRecipe(recipe.book_id, recipe.is_base), categories });
  }
  v = { ...v, owner: store.me(), recipe_id: target.id };
  if (mode === 'move' && recipe.best_version_id === v.id) {
    ops.push({ table: 'recipes', row: { ...recipe, best_version_id: null } });
  }
  const row = { ...target, name: target === other ? other.name : name,
    categories: uniqueNames(target === other ? [...other.categories, ...categories] : categories), archived_at: null };
  if (isBest) row.best_version_id = v.id;
  else if (row.best_version_id === v.id) row.best_version_id = null;
  ops.push({ table: 'recipes', row }, { table: 'recipe_versions', row: v });
  await store.write(ops);
  return { recipe: row, version: v };
}

/** Nieuwe of gewijzigde omrekeningen (stuks, el, tl ...) */
function unitOps(rows) {
  return rows.flatMap(({ ingredient, unit, grams }) => {
    const old = myUnits().find((u) => key(u.ingredient) === key(ingredient) && u.unit === unit);
    if (old?.grams === grams) return [];
    return [{ table: 'units', row: { ...(old || { id: newId(), owner: store.me(), unit }), ingredient: old?.ingredient || tidy(ingredient), grams } }];
  });
}
/** Eigen versies waarin dit ingrediënt in deze eenheid is ingevoerd. */
export function unitUses(ingredient, unit, skip = null) {
  return store.all('recipe_versions').filter((v) => mine(v) && v.id !== skip)
    .filter((v) => v.ingredients.some((i) => i.unit === unit && key(i.name) === key(ingredient)));
}
/** changes: [{ingredient, unit, from, to, keep}]; elke versie wordt één keer weggeschreven. */
export function unitVersionOps(changes, skip = null) {
  const rows = new Map();
  for (const c of changes.filter((x) => x.keep !== 'none')) for (const { id } of unitUses(c.ingredient, c.unit, skip)) {
    const v = rows.get(id) || store.get('recipe_versions', id);
    rows.set(id, { ...v, ingredients: v.ingredients.map((i) => (i.unit === c.unit && key(i.name) === key(c.ingredient) ? applyUnit(i, c.from, c.to, c.keep) : i)) });
  }
  return [...rows.values()].map((row) => ({ table: 'recipe_versions', row }));
}
/** Voor de vraag aan de gebruiker: om hoeveel recepten gaat het, met een voorbeeld. */
export function unitImpact({ ingredient, unit, from, to }, { skip = null, data = null } = {}) {
  const versions = data ? data.recipe_versions.filter((v) => v.ingredients.some((i) => i.unit === unit && key(i.name) === key(ingredient))) : unitUses(ingredient, unit, skip);
  const uses = versions.map((v) => ({ v, i: v.ingredients.find((x) => x.unit === unit && key(x.name) === key(ingredient)) }))
    .filter(({ i }) => { const n = amountOf(i, from); return n != null && Math.abs(n * to - i.grams) > 0.001; });
  const [found] = uses;
  if (!found) return null;
  return { recipes: new Set(uses.map(({ v }) => v.recipe_id)).size, name: (data ? data.recipes.find((r) => r.id === found.v.recipe_id) : store.get('recipes', found.v.recipe_id))?.name || '', amount: amountOf(found.i, from), grams: found.i.grams };
}
/** Vergelijkt eenheden van een ander met de eigen: nieuw, of dezelfde eenheid met een ander gewicht. */
export function unitDiff(units = []) {
  const fresh = []; const conflicts = []; const seen = new Set();
  for (const { ingredient, unit, grams } of units) {
    const k = `${key(ingredient)}|${unit}`;
    if (seen.has(k) || !(grams > 0)) continue;
    seen.add(k);
    const own = unitGrams(ingredient, unit);
    if (own == null) fresh.push({ ingredient: tidy(ingredient), unit, grams });
    else if (Math.abs(own - grams) > 1e-6) conflicts.push({ ingredient: tidy(ingredient), unit, grams, own });
  }
  return { fresh, conflicts };
}
/** plan: {add: nieuwe eenheden, take: overgenomen gewichten [{ingredient, unit, grams, own, keep}], align: alleen voor kopieën}. */
const planOps = (plan) => [...unitOps([...plan.add, ...plan.take]),
  ...unitVersionOps(plan.take.map((t) => ({ ingredient: t.ingredient, unit: t.unit, from: t.own, to: t.grams, keep: t.keep })))];
export const applyUnitPlan = (plan) => store.write(planOps(plan));
export const unitGrams = (ingredient, unit) => myUnits().find((u) => key(u.ingredient) === key(ingredient) && u.unit === unit)?.grams ?? null;

// ---------- categorieën ----------
export function setCategories(book, changes, categories) {
  // changes: Map(recipeId -> categorieën)
  return store.write([
    { table: 'books', row: { ...book, categories: uniqueNames(categories) } },
    ...[...changes].map(([id, cats]) => ({ table: 'recipes', row: { ...store.get('recipes', id), categories: uniqueNames(cats) } })),
  ]);
}

// ---------- lijst ----------
export const list = () => store.all('list_items').filter(mine).sort((a, b) => a.created_at.localeCompare(b.created_at));
export function addToList(recipe, version, comp, factor, portionGrams) {
  return put('list_items', {
    id: newId(), owner: store.me(), book_id: recipe.book_id, recipe_id: recipe.id,
    name: recipe.name, number: versionsOf(recipe.id).findIndex((v) => v.id === version.id) + 1,
    rows: comp.rows, base_name: comp.baseName, factor, portion_grams: portionGrams,
    oven: prepLine(version.oven), steps: version.steps, notes: version.notes || '', created_at: now(),
  });
}
export const clearList = () => store.write(list().map((i) => ({ table: 'list_items', id: i.id })));

// ---------- kopiëren (gedeeld boek, back-up terugzetten, overzetten naar account) ----------
const freeName = (name, taken) => {
  let n = name; let i = 2;
  while (taken.some((t) => key(t) === key(n))) n = `${name} (${i++})`;
  return n;
};
/**
 * Maakt nieuwe rijen met nieuwe id's van de opgegeven gegevens.
 * data: {books, recipes, recipe_versions, units}; targetBook: recepten in dit bestaande boek zetten.
 * plan: keuzes over eenheden (zie unitDiff); zonder plan blijven eigen eenheden staan en komen alleen nieuwe erbij.
 */
export async function cloneIn(data, targetBook = null, plan = null) {
  const ids = new Map();
  const fresh = (id) => { if (!ids.has(id)) ids.set(id, newId()); return ids.get(id); };
  const taken = store.all('books').filter(mine).map((b) => b.name);
  const ops = [];
  for (const b of data.books || []) {
    const name = freeName(b.name, taken);
    taken.push(name);
    ops.push({ table: 'books', row: { ...b, id: fresh(b.id), owner: store.me(), name } });
  }
  const names = targetBook ? allRecipesOf(targetBook.id).map((r) => r.name) : [];
  for (const r of [...data.recipes].sort((a, b) => b.is_base - a.is_base)) {
    ops.push({ table: 'recipes', row: {
      ...r, id: fresh(r.id), owner: store.me(), book_id: targetBook?.id || fresh(r.book_id),
      name: targetBook ? freeName(r.name, names) : r.name,
      best_version_id: r.best_version_id ? fresh(r.best_version_id) : null,
    } });
  }
  const known = new Set(data.recipes.map((r) => r.id));
  const choice = plan || { add: unitDiff(data.units).fresh, take: [], align: [] };
  ops.push(...planOps(choice));
  const id = (name, unit) => `${key(name)}|${unit}`;
  const theirs = new Map((data.units || []).map((u) => [id(u.ingredient, u.unit), u.grams]));
  const ours = new Map([...myUnits(), ...choice.add, ...choice.take].map((u) => [id(u.ingredient, u.unit), u.grams]));
  const keep = new Map(choice.align.map((a) => [id(a.ingredient, a.unit), a.keep]));
  // Andere omrekening dan de maker: aantal of gewicht aanpassen, zodat die twee blijven kloppen.
  const convert = (i) => {
    const k = i.unit && id(i.name, i.unit); const from = k && theirs.get(k);
    return from ? applyUnit(i, from, ours.get(k) ?? from, keep.get(k) === 'amount' ? 'amount' : 'grams') : i;
  };
  for (const v of data.recipe_versions) {
    if (!known.has(v.recipe_id)) continue;
    ops.push({ table: 'recipe_versions', row: {
      ...v, id: fresh(v.id), owner: store.me(), recipe_id: fresh(v.recipe_id), ingredients: v.ingredients.map(convert),
      base_recipe_id: known.has(v.base_recipe_id) ? fresh(v.base_recipe_id) : null,
    } });
  }
  await store.write(ops);
  return { bookId: ops.find((o) => o.table === 'books')?.row.id || targetBook?.id, recipeId: ops.find((o) => o.table === 'recipes' && !o.row.is_base)?.row.id };
}
/** Alles wat nodig is om een boek of recept te kopiëren, inclusief de gebruikte basisrecepten. */
export function bundle({ bookId, recipeId }) {
  let recipes;
  if (bookId) recipes = recipesOf(bookId);
  else recipes = [store.get('recipes', recipeId)];
  const ids = new Set(recipes.map((r) => r.id));
  for (const r of [...recipes]) for (const v of versionsOf(r.id)) {
    const b = v.base_recipe_id && store.get('recipes', v.base_recipe_id);
    if (b && !ids.has(b.id)) { ids.add(b.id); recipes.push(b); }
  }
  const versions = recipes.flatMap((r) => versionsOf(r.id));
  const used = new Set(versions.flatMap((v) => v.ingredients.map((i) => key(i.name))));
  return {
    books: bookId ? [{ ...store.get('books', bookId), archived_at: null }] : [],
    // Alleen de eenheden van de maker; die van jezelf of van anderen horen er niet bij.
    recipes, recipe_versions: versions, units: store.all('units').filter((u) => u.owner === recipes[0]?.owner && used.has(key(u.ingredient))),
  };
}
export const backup = () => ({
  app: 'receptenboek', format: 1, exported_at: now(),
  ...Object.fromEntries(['books', 'recipes', 'recipe_versions', 'units'].map((t) => [t, store.all(t).filter(mine)])),
});

// ---------- delen ----------
export const username = (id) => store.get('profiles', id)?.username || 'Onbekend';
export const friends = () => store.all('friendships').filter((f) => f.status === 'accepted')
  .map((f) => ({ id: f.id, user: f.requester === store.me() ? f.addressee : f.requester }))
  .map((f) => ({ ...f, name: username(f.user) })).sort(byName);
export const friendRequests = () => store.all('friendships').filter((f) => f.status === 'pending' && f.addressee === store.me());
export const sentRequests = () => store.all('friendships').filter((f) => f.status === 'pending' && f.requester === store.me());
export const incoming = (status) => store.all('shares').filter((s) => s.recipient === store.me() && s.status === status);
export const outgoing = () => store.all('shares').filter((s) => s.owner === store.me());
export const badge = () => friendRequests().length + incoming('pending').length + openSuggestions().length;

// ---------- voorstellen voor een gedeeld boek ----------
export const openSuggestions = () => store.all('suggestions').filter((s) => s.owner === store.me() && s.status === 'pending');
export const mySuggestions = (bookId) => store.all('suggestions').filter((s) => s.sender === store.me() && s.book_id === bookId)
  .sort((a, b) => b.created_at.localeCompare(a.created_at));

/** Een voorstel komt van iemand anders: alleen bekende velden in de juiste vorm overnemen. */
export function cleanBundle(data) {
  const list = (x) => (Array.isArray(x) ? x : []);
  const text = (x, n) => (typeof x === 'string' ? x : '').slice(0, n);
  const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const pos = (x) => (num(x) > 0 ? x : null);
  const date = (x, re) => (typeof x === 'string' && re.test(x) ? x : null);
  const recipes = list(data?.recipes).slice(0, 50).filter((r) => r && tidy(text(r.name, 120))).map((r) => ({
    id: String(r.id), name: tidy(text(r.name, 120)), is_base: r.is_base === true, book_id: null, archived_at: null, created_at: now(),
    categories: list(r.categories).map((c) => tidy(text(c, 60))).filter(Boolean).slice(0, 20), best_version_id: r.best_version_id ? String(r.best_version_id) : null,
  }));
  const versions = list(data?.recipe_versions).slice(0, 500).filter(Boolean).map((v) => ({
    id: String(v.id), recipe_id: String(v.recipe_id), date: date(v.date, /^\d{4}-\d{2}-\d{2}$/),
    created_at: date(v.created_at, /^\d{4}-\d{2}-\d{2}T/) || now(),
    base_recipe_id: v.base_recipe_id ? String(v.base_recipe_id) : null, base_grams: pos(v.base_grams),
    ingredients: list(v.ingredients).slice(0, 200).filter((i) => i && tidy(text(i.name, 120)) && num(i.grams) != null)
      .map((i) => ({ name: tidy(text(i.name, 120)), grams: i.grams, ...(text(i.unit, 20) && { unit: text(i.unit, 20), ...(num(i.amount) != null && { amount: i.amount }) }) })),
    steps: list(v.steps).slice(0, 200).map((s) => text(s, 2000)).filter(Boolean), notes: text(v.notes, 20000), rating: 0,
    oven: v.oven ? { label: text(v.oven.label, 40), items: prepItems(Array.isArray(v.oven.items) ? v.oven : { temp: num(v.oven.temp), minutes: pos(v.oven.minutes), text: text(v.oven.text, 300) })
      .slice(0, 50).map((i) => ({ name: tidy(text(i.name, 60)), value: text(i.value, 300) })).filter((i) => i.name && i.value) } : null,
    portions: v.portions ? { S: pos(v.portions.S), M: pos(v.portions.M), L: pos(v.portions.L) } : null,
  }));
  const units = list(data?.units).slice(0, 200).filter((u) => u && text(u.ingredient, 120) && text(u.unit, 20) && pos(u.grams))
    .map((u) => ({ ingredient: tidy(text(u.ingredient, 120)), unit: text(u.unit, 20), grams: u.grams }));
  return { books: [], recipes, recipe_versions: versions, units };
}
/** Het voorgestelde recept (beste versie) om te bekijken vóór het accepteren. */
export function suggestionPreview(data) {
  const main = data.recipes.find((r) => !r.is_base) || data.recipes[0];
  if (!main) return null;
  const bestOf = (r) => bestVersion(r, data.recipe_versions.filter((v) => v.recipe_id === r.id));
  const version = bestOf(main);
  if (!version) return null;
  const base = data.recipes.find((r) => r.id === version.base_recipe_id);
  const baseVersion = base && bestOf(base);
  return { recipe: main, version, comp: compose(version, baseVersion ? { name: base.name, version: baseVersion } : null, main.is_base) };
}
