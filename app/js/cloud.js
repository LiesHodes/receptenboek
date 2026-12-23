// Koppeling met Supabase: accounts, synchroniseren en delen.
// Zonder ingevulde config.json wordt dit bestand niet gebruikt en werkt de app alleen op dit apparaat.
import * as store from './store.js';

const USER_KEY = 'receptenboek-gebruiker';
const MAX_IDLE = 30 * 24 * 3600 * 1000; // een maand na de laatste activiteit
const COLUMNS = {
  books: 'id owner name description info color use_base portions prep categories archived_at created_at',
  recipes: 'id owner book_id name is_base categories best_version_id archived_at created_at',
  recipe_versions: 'id owner recipe_id date base_recipe_id base_grams ingredients steps notes oven portions rating created_at',
  units: 'id owner ingredient unit grams',
  list_items: 'id owner book_id recipe_id name number rows base_name factor portion_grams oven steps notes created_at',
};

let client = null;
let user = null; // {id, username, email, active}
let status = 'idle'; // idle | busy | offline | error
let hooks = { status() {}, error() {}, signedOut() {}, recovery() {} };

export const configured = () => !!client;
export const account = () => user;
export const syncStatus = () => status;
export const setHooks = (h) => { hooks = { ...hooks, ...h }; };

const save = () => (user ? localStorage.setItem(USER_KEY, JSON.stringify(user)) : localStorage.removeItem(USER_KEY));

export async function init(config) {
  if (!config?.supabaseUrl || !config?.supabaseKey) return false;
  await new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = './vendor/supabase.js'; s.onload = ok; s.onerror = no;
    document.head.append(s);
  });
  client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: 'receptenboek-sessie' },
  });
  client.auth.onAuthStateChange((event) => {
    // Buiten deze callback om, anders wacht de Supabase-client op zichzelf.
    if (event === 'PASSWORD_RECOVERY') setTimeout(() => hooks.recovery());
    if (event === 'SIGNED_OUT' && user) setTimeout(() => { user = null; save(); hooks.signedOut(); });
  });
  await client.auth.getSession().catch(() => {});
  try { user = JSON.parse(localStorage.getItem(USER_KEY)); } catch { user = null; }
  if (user && Date.now() - user.active > MAX_IDLE) await signOut();
  if (user) touch();
  return true;
}
/** Onthoudt de laatste activiteit; daarna blijft iemand nog een maand ingelogd. */
export function touch() {
  if (!user || Date.now() - user.active < 60000) return;
  user.active = Date.now(); save();
}

// ---------- foutmeldingen ----------
const MESSAGES = [
  [/invalid login/i, 'Gebruikersnaam of wachtwoord klopt niet.'],
  [/already registered|already been registered/i, 'Er bestaat al een account met dit e-mailadres.'],
  [/email.*(invalid|validate)|invalid.*email/i, 'Dit e-mailadres wordt niet geaccepteerd. Controleer het adres.'],
  [/not confirmed/i, 'Bevestig eerst je e-mailadres via de link in je mail.'],
  [/password.*(least|short|weak|characters)/i, 'Dit wachtwoord is te zwak. Gebruik minstens 8 tekens.'],
  [/different from the old/i, 'Kies een ander wachtwoord dan je huidige.'],
  [/signups? not allowed|disabled/i, 'Nieuwe accounts zijn uitgeschakeld. Vraag de beheerder.'],
  [/rate limit|too many/i, 'Te veel pogingen achter elkaar. Probeer het later opnieuw.'],
  [/saving new user|duplicate key.*username/i, 'Deze gebruikersnaam is al in gebruik.'],
  [/fetch|network|load failed/i, 'Geen verbinding. Controleer je internet en probeer het opnieuw.'],
];
function fail(error) {
  const text = error?.message || String(error);
  if (error?.code === 'P0001') return new Error(text); // eigen Nederlandse melding uit de database
  return new Error(MESSAGES.find(([re]) => re.test(text))?.[1] || `Er ging iets mis: ${text}`);
}
async function run(promise) {
  let r;
  try { r = await promise; } catch (e) { throw fail(e); }
  if (r.error) throw fail(r.error);
  return r.data;
}
const rpc = (name, args) => run(client.rpc(name, args));

// ---------- account ----------
async function setUser(authUser) {
  const [p] = await run(client.from('profiles').select('*').eq('id', authUser.id));
  user = { id: authUser.id, email: authUser.email, username: p?.username || authUser.email, active: Date.now() };
  save();
  return user;
}
export async function signIn(identifier, password) {
  let email = identifier.trim();
  if (!email.includes('@')) {
    email = await rpc('resolve_login', { name: email, password });
    if (!email) throw new Error('Gebruikersnaam of wachtwoord klopt niet.');
  }
  return setUser((await run(client.auth.signInWithPassword({ email, password }))).user);
}
export const usernameAvailable = (name) => rpc('username_available', { name });
/** Geeft true als de gebruiker meteen is ingelogd, false als er eerst een mail bevestigd moet worden. */
export async function signUp(username, email, password) {
  const data = await run(client.auth.signUp({ email, password, options: { data: { username } } }));
  if (!data.session) return false;
  await setUser(data.user);
  return true;
}
export async function signOut() {
  user = null; save();
  await client.auth.signOut({ scope: 'local' }).catch(() => {});
}
export const requestReset = (email) => run(client.auth.resetPasswordForEmail(email, { redirectTo: location.href.split(/[#?]/)[0] }));
export async function changePassword(password, current = null) {
  if (current != null) await run(client.auth.signInWithPassword({ email: user.email, password: current }));
  const { user: u } = await run(client.auth.updateUser({ password }));
  if (!user) await setUser(u);
}
export async function changeUsername(username) {
  await run(client.from('profiles').update({ username }).eq('id', user.id));
  user.username = username; save();
  await sync();
}
export async function deleteAccount() {
  await rpc('delete_account');
  await signOut();
}

// ---------- vrienden en delen ----------
const then = async (p) => { const r = await p; await sync(); return r; };
export const addFriend = (identifier) => then(rpc('send_friend_request', { identifier }));
export const acceptFriend = (id) => then(rpc('accept_friend', { request: id }));
export const removeFriend = (id) => then(run(client.from('friendships').delete().eq('id', id)));
export async function share(identifier, { bookId = null, recipeId = null }) {
  await sync(); // het item moet eerst op de server staan
  return then(rpc('share_item', { identifier, book: bookId, recipe: recipeId }));
}
export const acceptShare = (id) => then(rpc('accept_share', { share: id }));
export const removeShare = (id) => then(run(client.from('shares').delete().eq('id', id)));

/** Een eigen recept voorstellen aan de beheerder van een gedeeld boek; data is een momentopname. */
export const suggest = (bookId, title, note, data) => then(rpc('suggest_recipe', { book: bookId, title, note, data }));
/** Geeft false als het voorstel al op een ander apparaat is behandeld. */
export const answerSuggestion = (id, accept) => then(rpc('answer_suggestion', { suggestion: id, accept }));
export const removeSuggestion = (id) => then(run(client.from('suggestions').delete().eq('id', id)));

// ---------- synchroniseren ----------
function setStatus(s) { if (s !== status) { status = s; hooks.status(s); } }
// 404 betekent dat de tabellen nog niet zijn aangemaakt; ook dan wijzigingen bewaren.
const temporary = (r) => !r.status || r.status === 401 || r.status === 404 || r.status === 408 || r.status === 429 || r.status >= 500;

async function send(table, ops) {
  if (ops[0].row) {
    const cols = COLUMNS[table].split(' ');
    const rows = [...new Map(ops.map((o) => [o.id, o.row])).values()]
      .map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null])));
    return client.from(table).upsert(rows, { onConflict: 'id' });
  }
  return client.from(table).delete().in('id', ops.map((o) => o.id));
}
/** Verstuurt de outbox op volgorde. Geeft false als er (tijdelijk) geen verbinding is. */
async function flush() {
  const queue = await store.outbox();
  for (let i = 0; i < queue.length;) {
    const first = queue[i];
    let n = 1;
    while (i + n < queue.length && n < 100 && queue[i + n].table === first.table && !queue[i + n].row === !first.row) n += 1;
    let batch = queue.slice(i, i + n);
    let r = await send(first.table, batch);
    if (r.error && !temporary(r) && n > 1) { batch = [first]; r = await send(first.table, batch); }
    if (r.error) {
      if (temporary(r)) return false;
      console.error('Wijziging geweigerd', first.table, r.error);
      hooks.error(`Een wijziging kon niet worden opgeslagen in je account: ${r.error.message}`);
    }
    await store.outboxRemove(batch.map((o) => o.key));
    i += batch.length;
  }
  return true;
}
async function fetchAll(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from(table).select('*').order('id').range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
let running = null; let again = false;
/** Eerst eigen wijzigingen versturen, dan alles ophalen. Nooit twee keer tegelijk, ook niet over tabbladen heen. */
export function sync() {
  if (!client || !user || !store.isCloud()) return Promise.resolve();
  if (running) { again = true; return running; }
  const lock = navigator.locks ? (f) => navigator.locks.request('receptenboek-sync', f) : (f) => f();
  running = lock(async () => {
    setStatus('busy');
    do {
      again = false;
      const id = user?.id;
      try {
        if (!(await flush())) throw new TypeError('offline');
        const rows = await Promise.all(store.TABLES.map(fetchAll));
        if (user?.id !== id || store.me() !== id) return;
        await store.replaceAll(Object.fromEntries(store.TABLES.map((t, i) => [t, rows[i]])));
        setStatus('idle');
      } catch (e) {
        if (!(e instanceof TypeError)) console.warn('Synchroniseren mislukt', e);
        setStatus(navigator.onLine && !(e instanceof TypeError) && !/fetch/i.test(e?.message) ? 'error' : 'offline');
        return;
      }
    } while (again);
  }).finally(() => { running = null; });
  return running;
}
let timer;
export function startSync() {
  store.subscribe((source) => {
    if (source !== 'local') return;
    clearTimeout(timer); timer = setTimeout(sync, 400);
  });
  addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { touch(); sync(); } });
  addEventListener('pointerdown', touch, { passive: true });
  setInterval(() => { if (!document.hidden) sync(); }, 60000);
}
