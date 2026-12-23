// Lokale opslag (IndexedDB) met de volledige inhoud in het geheugen.
// Elke wijziging wordt eerst op het apparaat bewaard. Is er een account actief,
// dan komt dezelfde wijziging ook in de 'outbox' en stuurt cloud.js die door.

export const TABLES = ['profiles', 'books', 'recipes', 'recipe_versions', 'units', 'list_items', 'friendships', 'shares', 'suggestions'];

let db = null;
let mem = blank();
let online = false; // true = wijzigingen ook in de outbox zetten
let uid = 'local';
const listeners = new Set();
const channel = 'BroadcastChannel' in self ? new BroadcastChannel('receptenboek') : null;

function blank() { return Object.fromEntries(TABLES.map((t) => [t, new Map()])); }
const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error); });
const dbName = (scope) => `receptenboek-${scope}`;

function openDb(scope) {
  const r = indexedDB.open(dbName(scope), 2);
  r.onupgradeneeded = () => {
    const has = r.result.objectStoreNames;
    TABLES.filter((t) => !has.contains(t)).forEach((t) => r.result.createObjectStore(t, { keyPath: 'id' }));
    if (!has.contains('outbox')) r.result.createObjectStore('outbox', { autoIncrement: true });
  };
  return req(r);
}
async function load() {
  const tx = db.transaction(TABLES);
  const rows = await Promise.all(TABLES.map((t) => req(tx.objectStore(t).getAll())));
  mem = blank();
  TABLES.forEach((t, i) => rows[i].forEach((r) => mem[t].set(r.id, r)));
}

export async function open(scope) {
  db?.close();
  uid = scope;
  online = scope !== 'local';
  db = await openDb(scope);
  db.onversionchange = () => db?.close();
  await load();
}
export function close() { db?.close(); db = null; mem = blank(); }
export async function destroy(scope) { close(); await req(indexedDB.deleteDatabase(dbName(scope))); }

export const me = () => uid;
export const isCloud = () => online;
export const all = (t) => [...mem[t].values()];
export const get = (t, id) => mem[t].get(id) || null;

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = (source) => listeners.forEach((fn) => fn(source));
channel?.addEventListener('message', async (e) => {
  if (db && e.data === uid) { await load(); emit('remote'); }
});

/** ops: [{table, row}] om op te slaan of [{table, id}] om te verwijderen. In één transactie. */
export async function write(ops) {
  if (!ops.length) return;
  const tables = [...new Set(ops.map((o) => o.table))];
  const tx = db.transaction(online ? [...tables, 'outbox'] : tables, 'readwrite');
  const finished = done(tx);
  for (const o of ops) {
    if (o.row) tx.objectStore(o.table).put(o.row); else tx.objectStore(o.table).delete(o.id);
    if (online) tx.objectStore('outbox').add({ table: o.table, row: o.row || null, id: o.row?.id || o.id });
  }
  await finished;
  for (const o of ops) if (o.row) mem[o.table].set(o.row.id, o.row); else mem[o.table].delete(o.id);
  channel?.postMessage(uid);
  emit('local');
}

// ---------- alleen voor cloud.js ----------
export async function outbox() {
  const s = db.transaction('outbox').objectStore('outbox');
  const [keys, values] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
  return keys.map((k, i) => ({ key: k, ...values[i] }));
}
export async function outboxRemove(keys) {
  const tx = db.transaction('outbox', 'readwrite');
  const finished = done(tx);
  keys.forEach((k) => tx.objectStore('outbox').delete(k));
  await finished;
}
/** Vervangt alles door de stand van de server, met nog niet verzonden wijzigingen eroverheen. */
export async function replaceAll(data) {
  const pending = await outbox();
  const next = blank();
  TABLES.forEach((t) => (data[t] || []).forEach((r) => next[t].set(r.id, r)));
  pending.forEach((o) => { if (o.row) next[o.table].set(o.id, o.row); else next[o.table].delete(o.id); });
  const snapshot = (m) => JSON.stringify(TABLES.map((t) => [...m[t].values()].sort((a, b) => a.id.localeCompare(b.id))));
  const changed = snapshot(next) !== snapshot(mem);
  if (!changed) return false;
  const tx = db.transaction(TABLES, 'readwrite');
  const finished = done(tx);
  TABLES.forEach((t) => {
    const s = tx.objectStore(t);
    s.clear();
    next[t].forEach((r) => s.put(r));
  });
  await finished;
  mem = next;
  channel?.postMessage(uid);
  emit('remote');
  return true;
}
