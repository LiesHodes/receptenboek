// Bewerkingen op receptenboeken: alles wat meer is dan één rij lezen of schrijven.
import * as store from './store.js';
import {
  key, tidy, sortVersions, bestVersion, compose, uniqueNames, DEFAULT_PORTIONS, unitMap, ovenText,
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
export const ingredientNames = () => uniqueNames([
  ...store.all('recipe_versions').flatMap((v) => v.ingredients.map((i) => i.name)),
  ...store.all('units').map((u) => u.ingredient),
]);
/** Gegevens om op te filteren; het ingrediëntenfilter kijkt naar alle versies en hun basis. */
export function filterItems(recipes) {
  return recipes.map((recipe) => {
    const versions = versionsOf(recipe.id);
    return {
      recipe, name: recipe.name, categories: recipe.categories || [],
      rating: bestVersion(recipe, versions)?.rating || 0,
      ingredients: uniqueNames(versions.flatMap((v) => compose(v, baseFor(v), recipe.is_base).rows.map((r) => r.name))),
    };
  });
}
/** Eigen eenheden gaan voor die van iemand die iets met je deelt. */
export const units = () => unitMap(store.all('units').sort((a, b) => mine(b) - mine(a)));
export const myUnits = () => store.all('units').filter(mine);

export const usersOfBase = (recipeId) => {
  const ids = new Set(store.all('recipe_versions').filter((v) => v.base_recipe_id === recipeId).map((v) => v.recipe_id));
  return [...ids].map((id) => store.get('recipes', id)).filter(Boolean);
};

// ---------- boeken ----------
export const emptyBook = () => ({
  id: newId(), owner: store.me(), name: '', description: '', info: '', use_base: false, color: 'petrol',
  portions: structuredClone(DEFAULT_PORTIONS), categories: [], archived_at: null, created_at: now(),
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
export async function saveEdit({ mode, recipe, version, name, categories, isBest, unitRows = [] }) {
  const ops = unitOps(unitRows);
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
export const saveUnits = (rows) => store.write(unitOps(rows));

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
    oven: ovenText(version.oven), steps: version.steps, notes: version.notes || '', created_at: now(),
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
 */
export async function cloneIn(data, targetBook = null) {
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
  for (const v of data.recipe_versions) {
    if (!known.has(v.recipe_id)) continue;
    ops.push({ table: 'recipe_versions', row: {
      ...v, id: fresh(v.id), owner: store.me(), recipe_id: fresh(v.recipe_id),
      base_recipe_id: known.has(v.base_recipe_id) ? fresh(v.base_recipe_id) : null,
    } });
  }
  const mineUnits = new Set(myUnits().map((u) => `${key(u.ingredient)}|${u.unit}`));
  for (const u of data.units || []) {
    const k = `${key(u.ingredient)}|${u.unit}`;
    if (!mineUnits.has(k)) ops.push({ table: 'units', row: { ...u, id: newId(), owner: store.me() } });
    mineUnits.add(k);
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
    recipes, recipe_versions: versions, units: store.all('units').filter((u) => used.has(key(u.ingredient))),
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
export const badge = () => friendRequests().length + incoming('pending').length;
