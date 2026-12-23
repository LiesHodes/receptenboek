// Start van de app: configuratie, inloggen, navigatie en installatie.
import { h, icon, iconButton, fill, go, toast, confirm, button } from './ui.js';
import * as store from './store.js';
import * as model from './model.js';
import * as cloud from './cloud.js';
import { booksView, bookEditView } from './views/books.js';
import { bookView, sharedRecipeView } from './views/book.js';
import { editorView } from './views/editor.js';
import { listView } from './views/list.js';
import { categoriesView, archiveView, unitsView, dataView } from './views/manage.js';
import { authScreen, accountView, notificationsView, passwordDialog } from './views/account.js';

const app = document.getElementById('app');
const routes = {
  boeken: booksView, 'boek-bewerken': bookEditView, boek: bookView, 'recept-bewerken': editorView, gedeeld: sharedRecipeView,
  lijst: listView, categorieen: categoriesView, archief: archiveView, eenheden: unitsView, gegevens: dataView,
  meldingen: notificationsView, account: () => accountView(signOut),
};
let view = null; let currentHash = ''; let stale = false; let started = false; let installEvent = null;

// ---------- raamwerk ----------
const drawer = h('nav', { class: 'drawer', id: 'menu', 'aria-label': 'Hoofdmenu' });
const scrim = h('div', { class: 'scrim', onclick: () => openMenu(false) });
const bar = h('header', { class: 'topbar' });
const main = h('main', { id: 'main', tabindex: -1 });
const openMenu = (open) => { document.body.classList.toggle('menu-open', open); };

function drawMenu() {
  const item = (id, ico, label, badge) => h('a', { href: `#/${id}`, 'aria-current': view?.nav === id ? 'page' : null, onclick: () => openMenu(false) }, icon(ico), h('span', {}, label), badge > 0 && h('span', { class: 'badge alert' }, badge));
  const user = cloud.account();
  const status = { busy: 'Bezig met opslaan ...', offline: 'Offline. Wijzigingen worden later verstuurd.', error: 'Synchroniseren lukt niet.', idle: 'Alles is opgeslagen in je account.' }[cloud.syncStatus()];
  fill(drawer, h('div', { class: 'drawer-head' }, h('img', { src: './icons/icon.svg', alt: '', width: 36, height: 36 }), h('strong', {}, 'Receptenboek'), iconButton('close', 'Menu sluiten', () => openMenu(false), { class: 'only-narrow' })),
    item('boeken', 'book', 'Receptenboeken'), item('lijst', 'list', 'Lijst', 0), item('categorieen', 'tag', 'Categorieën'), item('archief', 'archive', 'Archief'), item('meldingen', 'bell', 'Meldingen', model.badge()), item('eenheden', 'scale', 'Eenheden'), item('gegevens', 'transfer', 'Importeren en back-up'),
    h('div', { class: 'spacer' }),
    installEvent && h('button', { type: 'button', onclick: async () => { installEvent.prompt(); await installEvent.userChoice; installEvent = null; drawMenu(); } }, icon('plus'), h('span', {}, 'App installeren')),
    h('p', { class: `sync ${user ? cloud.syncStatus() : ''}` }, user ? status : 'Alleen op dit apparaat'),
    item('account', 'user', user ? user.username : 'Account'), user && h('button', { type: 'button', onclick: () => signOut() }, icon('logout'), h('span', {}, 'Uitloggen')));
}
function drawBar() {
  const n = model.badge(); const listCount = model.list().length;
  fill(bar, h('div', { class: 'bar-start' }, h('div', { class: 'with-badge only-narrow' }, iconButton('menu', n ? `Menu, ${n} meldingen` : 'Menu', () => openMenu(true)), n > 0 && h('span', { class: 'badge alert' }, n)),
    view.back && iconButton('back', 'Terug', () => go(view.back))),
  h('div', { class: 'bar-title' }, h('h1', {}, view.title), view.subtitle && h('small', {}, view.subtitle)),
  h('div', { class: 'bar-end' }, view.actions, view.nav !== 'lijst' && listCount > 0 && h('a', { class: 'icon-btn with-badge', href: '#/lijst', 'aria-label': `Lijst, ${listCount} recepten`, title: 'Lijst' }, icon('list'), h('span', { class: 'badge' }, listCount))));
}
function render({ keep = false } = {}) {
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const next = routes[name || 'boeken']?.(...args);
  if (!next) { if (name !== 'boeken') { location.replace('#/boeken'); } return; }
  const y = scrollY;
  view = next; currentHash = location.hash; stale = false;
  document.title = `${view.title} - Receptenboek`;
  const openDetails = keep ? [...main.querySelectorAll('details')].map((d) => d.open) : [];
  drawBar(); drawMenu(); fill(main, view.body);
  if (keep) { main.querySelectorAll('details').forEach((d, i) => { if (openDetails[i] != null) d.open = openDetails[i]; }); scrollTo(0, y); } else { scrollTo(0, 0); main.focus({ preventScroll: true }); }
}
/** Gegevens zijn veranderd: opnieuw tekenen, maar niet terwijl iemand typt of iets bewerkt. */
function refresh() {
  if (!started || !view) return;
  drawMenu(); drawBar();
  if (view.live === false) return;
  const busy = main.contains(document.activeElement) && document.activeElement.matches('input, textarea, select');
  if (busy || document.querySelector('dialog[open]')) { stale = true; return; }
  render({ keep: true });
}
async function onHash() {
  if (!started || location.hash === currentHash) return;
  if (view?.guard?.dirty) {
    const target = location.hash;
    history.replaceState(null, '', currentHash);
    if (!(await confirm('Niet opgeslagen', 'Je wijzigingen gaan verloren als je dit scherm verlaat.', 'Verlaten', true))) return;
    view.guard.dirty = false; location.hash = target; return;
  }
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  render();
}

// ---------- in- en uitloggen ----------
async function start(scope) {
  await store.open(scope);
  started = true;
  if (!location.hash.startsWith('#/')) history.replaceState(null, '', '#/boeken');
  fill(app, drawer, scrim, h('div', { class: 'shell' }, bar, main));
  render();
  navigator.storage?.persist?.();
}
function showLogin() {
  started = false; view = null; openMenu(false);
  fill(app, authScreen(async () => {
    const user = cloud.account();
    await start(user.id);
    await cloud.sync(); refresh(); // laat een intussen geopend formulier staan
    await offerLocal();
  }));
}
async function signOut(force = false) {
  if (!force) {
    await cloud.sync();
    const n = (await store.outbox()).length;
    if (n && !(await confirm('Nog niet alles is verstuurd', `Er ${n === 1 ? 'staat 1 wijziging' : `staan ${n} wijzigingen`} alleen op dit apparaat. Als je nu uitlogt, gaan die verloren.`, 'Toch uitloggen', true))) return;
  }
  const scope = store.me();
  started = false;
  await cloud.signOut();
  await store.destroy(scope); // op een gedeeld apparaat blijven geen recepten achter
  history.replaceState(null, '', location.pathname);
  showLogin();
}
/** Recepten die vóór het inloggen op dit apparaat stonden, eenmalig naar het account zetten. */
async function offerLocal() {
  const user = store.me();
  await store.open('local');
  const data = model.backup();
  await store.open(user);
  if (!data.books.length || localStorage.getItem('receptenboek-overgezet')) return;
  const yes = await confirm('Recepten op dit apparaat', `Er ${data.books.length === 1 ? 'staat 1 receptenboek' : `staan ${data.books.length} receptenboeken`} alleen op dit apparaat. Wil je die in je account zetten?`, 'Overzetten');
  if (yes && await model.cloneIn(data)) { localStorage.setItem('receptenboek-overgezet', '1'); toast('Je recepten staan nu in je account.'); }
}

// ---------- opstarten ----------
async function boot() {
  let config = {};
  try { config = await (await fetch('./config.json')).json(); } catch { /* zonder configuratie werkt de app lokaal */ }
  store.subscribe(refresh);
  addEventListener('hashchange', onHash);
  addEventListener('hertekenen', () => { if (started) render({ keep: true }); });
  addEventListener('focusout', () => setTimeout(() => { if (stale) refresh(); }, 50));
  document.addEventListener('close', () => setTimeout(() => { if (stale) refresh(); }, 50), true);
  addEventListener('beforeunload', (e) => { if (view?.guard?.dirty) e.preventDefault(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') openMenu(false); });
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; if (started) drawMenu(); });

  let recovering = false;
  cloud.setHooks({ status: () => { if (started) drawMenu(); }, error: (m) => toast(m, { error: true }),
    signedOut: () => { store.close(); showLogin(); toast('Je bent uitgelogd. Log opnieuw in.'); }, recovery: () => { recovering = true; passwordDialog({ recovery: true }).then((ok) => { if (ok) location.replace(location.pathname); }); } });
  if (await cloud.init(config)) {
    cloud.startSync();
    const user = cloud.account();
    if (user && !recovering) { await start(user.id); cloud.sync(); } else showLogin();
  } else await start('local');
}
boot().catch((e) => { console.error(e); fill(app, h('main', { class: 'auth' }, h('div', { class: 'auth-card' }, h('h1', {}, 'De app kon niet starten'), h('p', {}, 'Controleer of je browser opslag toestaat (geen privévenster) en probeer het opnieuw.'), h('p', { class: 'hint' }, e.message), button('Opnieuw proberen', () => location.reload(), { kind: 'primary' })))); });

if ('serviceWorker' in navigator) {
  const hadWorker = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    const offer = (w) => toast('Er is een nieuwe versie van de app.', { action: 'Vernieuwen', onaction: () => w.postMessage('activeer') });
    if (reg.waiting && hadWorker) offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch((e) => console.warn('Service worker niet geregistreerd', e));
}
