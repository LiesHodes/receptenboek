// P1/P2: inloggen en registreren. P12/P13: account en vrienden. P14: meldingen.
import { h, button, iconButton, field, input, password, help, empty, go, fill, formDialog, confirm, attempt, toast, icon, dialog } from '../ui.js';
import * as model from '../model.js';
import * as cloud from '../cloud.js';
import * as store from '../store.js';
import { ingredientTable, takeUnits, unitPlan } from './shared.js';
import { prepLine, unitMap } from '../domain.js';

const NAME_RE = /^[A-Za-z0-9._-]{3,30}$/;
const logo = () => h('img', { src: './icons/icon.svg', alt: '', class: 'logo', width: 112, height: 112 });
const withIcon = (ico, el) => h('div', { class: 'icon-input' }, icon(ico), el);
const checkName = (n) => { if (!NAME_RE.test(n)) throw new Error('Gebruik 3 tot 30 letters, cijfers, punten, streepjes of liggende streepjes, zonder spaties.'); };
const checkPass = (a, b) => { if (a.length < 8) throw new Error('Gebruik een wachtwoord van minstens 8 tekens.'); if (a !== b) throw new Error('De wachtwoorden zijn niet hetzelfde.'); };

/** Volledig scherm voor inloggen en registreren. done() start de app. */
export function authScreen(done) {
  const box = h('main', { class: 'auth' });
  const submit = (fn, error) => async (e) => {
    e.preventDefault(); const b = e.submitter; if (b) b.disabled = true; error.textContent = '';
    try { await fn(); } catch (x) { error.textContent = x.message; } finally { if (b) b.disabled = false; }
  };
  function login(message) {
    const id = input({ autocomplete: 'username', autocapitalize: 'none', placeholder: 'Gebruikersnaam of e-mailadres', 'aria-label': 'Gebruikersnaam of e-mailadres' });
    const { input: pw, el: pwBox } = password({ autocomplete: 'current-password', placeholder: 'Wachtwoord', 'aria-label': 'Wachtwoord' });
    const error = h('p', { class: 'error-text', role: 'alert' });
    fill(box, h('form', { class: 'auth-card', novalidate: true, onsubmit: submit(async () => {
      if (!id.value.trim() || !pw.value) throw new Error('Vul je gebruikersnaam en wachtwoord in.');
      await cloud.signIn(id.value, pw.value); await done();
    }, error) }, logo(), h('h1', {}, 'Receptenboek'), message && h('p', { class: 'done' }, message), withIcon('user', id), withIcon('lock', pwBox), error,
    button('Inloggen', null, { kind: 'primary', type: 'submit' }), h('button', { type: 'button', class: 'link', onclick: register }, 'Nieuw account aanmaken'), h('button', { type: 'button', class: 'link quiet', onclick: forgot }, 'Wachtwoord vergeten')));
  }
  function register() {
    const name = input({ autocomplete: 'username', autocapitalize: 'none', maxlength: 30 });
    const mail = input({ type: 'email', autocomplete: 'email' });
    const { input: p1, el: p1Box } = password({ autocomplete: 'new-password' }); const { input: p2, el: p2Box } = password({ autocomplete: 'new-password' });
    const nameError = h('p', { class: 'error-text', role: 'alert' }); const pwError = h('p', { class: 'error-text', role: 'alert' }); const error = h('p', { class: 'error-text', role: 'alert' });
    const checkFree = async () => {
      nameError.textContent = '';
      if (!name.value.trim()) return;
      try { checkName(name.value.trim()); if (!(await cloud.usernameAvailable(name.value.trim()))) nameError.textContent = 'Deze gebruikersnaam is al in gebruik.'; } catch (x) { nameError.textContent = x.message; }
    };
    name.addEventListener('change', checkFree);
    p2.addEventListener('input', () => { pwError.textContent = p2.value && !p1.value.startsWith(p2.value) ? 'De wachtwoorden zijn niet hetzelfde.' : ''; });
    fill(box, h('form', { class: 'auth-card', novalidate: true, onsubmit: submit(async () => {
      const n = name.value.trim(); checkName(n);
      if (!/^\S+@\S+\.\S+$/.test(mail.value.trim())) throw new Error('Vul een geldig e-mailadres in.');
      checkPass(p1.value, p2.value);
      if (!(await cloud.usernameAvailable(n))) throw new Error('Deze gebruikersnaam is al in gebruik.');
      if (await cloud.signUp(n, mail.value.trim(), p1.value)) await done(); else login('Je account is aangemaakt. Bevestig je e-mailadres via de link in je mail en log daarna in.');
    }, error) }, h('h1', {}, 'Nieuw account'), field('Gebruikersnaam', name, { hint: 'Hiermee kunnen anderen je vinden om recepten te delen.' }), nameError,
    field('E-mailadres', mail, { hint: 'Alleen om in te loggen en je wachtwoord te herstellen. Anderen zien dit niet.' }), field('Wachtwoord', p1Box, { hint: 'Minstens 8 tekens.' }), field('Herhaal wachtwoord', p2Box), pwError, error,
    button('Account aanmaken', null, { kind: 'primary', type: 'submit' }), h('button', { type: 'button', class: 'link', onclick: () => login() }, 'Ik heb al een account')));
  }
  function forgot() {
    const mail = input({ type: 'email', autocomplete: 'email' }); const error = h('p', { class: 'error-text', role: 'alert' });
    fill(box, h('form', { class: 'auth-card', novalidate: true, onsubmit: submit(async () => {
      if (!/^\S+@\S+\.\S+$/.test(mail.value.trim())) throw new Error('Vul het e-mailadres van je account in.');
      await cloud.requestReset(mail.value.trim()); login('Als dit adres bij een account hoort, krijg je een mail met een link.');
    }, error) }, h('h1', {}, 'Wachtwoord vergeten'), h('p', {}, 'Vul je e-mailadres in. Je krijgt een link om een nieuw wachtwoord te kiezen.'), field('E-mailadres', mail), error,
    button('Link versturen', null, { kind: 'primary', type: 'submit' }), h('button', { type: 'button', class: 'link', onclick: () => login() }, 'Terug naar inloggen')));
  }
  login();
  return box;
}

export function passwordDialog({ recovery = false } = {}) {
  const fields = ['current-password', 'new-password', 'new-password'].map((ac) => password({ autocomplete: ac }));
  const [old, p1, p2] = fields.map((f) => f.input); const [oldBox, p1Box, p2Box] = fields.map((f) => f.el);
  return formDialog(recovery ? 'Kies een nieuw wachtwoord' : 'Wachtwoord veranderen', () => [!recovery && field('Huidig wachtwoord', oldBox), field('Nieuw wachtwoord', p1Box, { hint: 'Minstens 8 tekens.' }), field('Herhaal nieuw wachtwoord', p2Box)], {
    onsubmit: async () => { checkPass(p1.value, p2.value); await cloud.changePassword(p1.value, recovery ? null : old.value); toast('Je wachtwoord is gewijzigd.'); },
  });
}
function addFriend() {
  const who = input({ autocapitalize: 'none' });
  return formDialog('Vriend toevoegen', () => field('Gebruikersnaam of e-mailadres', who), { submit: 'Verzoek versturen', onsubmit: async () => {
    if (!who.value.trim()) throw new Error('Vul een gebruikersnaam of e-mailadres in.');
    toast((await cloud.addFriend(who.value)) === 'accepted' ? 'Jullie zijn nu vrienden.' : 'Het verzoek is verstuurd.');
  } });
}

export function accountView(signOut) {
  const counts = h('div', { class: 'panel rows' }, h('div', { class: 'line' }, 'Aantal receptenboeken', h('strong', {}, model.books().length)),
    h('div', { class: 'line' }, 'Aantal recepten', h('strong', {}, model.books().reduce((n, b) => n + model.recipesOf(b.id).length, 0))));
  const user = cloud.account();
  if (!user) {
    return { title: 'Account', nav: 'account', body: h('div', { class: 'narrow stack' }, h('div', { class: 'panel' }, h('h3', {}, 'Alleen op dit apparaat'),
      h('p', {}, 'De app is nog niet met Supabase verbonden. Alles werkt, maar je recepten staan alleen op dit apparaat. Maak af en toe een back-up.'), button('Naar back-up', () => go('gegevens'))), counts) };
  }
  const friends = model.friends(); const sent = model.sentRequests();
  const rename = () => { const n = input({ value: user.username, maxlength: 30, autocapitalize: 'none' }); return formDialog('Gebruikersnaam wijzigen', () => field('Gebruikersnaam', n), { onsubmit: async () => { checkName(n.value.trim()); await cloud.changeUsername(n.value.trim()); dispatchEvent(new Event('hertekenen')); } }); };
  const remove = () => { const t = input({ autocapitalize: 'none' }); return formDialog('Account verwijderen', () => [h('p', {}, 'Dit verwijdert je account met al je receptenboeken, recepten en gedeelde items. Dit kun je niet ongedaan maken. Maak eerst een back-up als je iets wilt bewaren.'), field(`Typ ${user.username} om te bevestigen`, t)], { submit: 'Definitief verwijderen', onsubmit: async () => { if (t.value.trim() !== user.username) throw new Error('De naam komt niet overeen.'); await cloud.deleteAccount(); await signOut(true); } }); };
  return { title: 'Account', nav: 'account', body: h('div', { class: 'narrow stack' },
    h('div', { class: 'panel rows' }, h('div', { class: 'line' }, icon('user'), h('span', {}, h('strong', {}, user.username), h('small', {}, user.email)), iconButton('edit', 'Gebruikersnaam wijzigen', rename)),
      h('div', { class: 'line' }, icon('lock'), h('span', {}, 'Wachtwoord'), button('Veranderen', () => passwordDialog(), { kind: 'small' }))), counts,
    h('div', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Vrienden'), help('Vrienden', 'Met vrienden deel je recepten sneller: je kiest ze uit een lijstje. Zij moeten je verzoek eerst accepteren.', 'Delen met iemand die geen vriend is kan ook, met de gebruikersnaam of het e-mailadres.')),
      friends.length + sent.length ? h('div', { class: 'rows' }, friends.map((f) => h('div', { class: 'line' }, h('span', {}, f.name), iconButton('trash', `${f.name} verwijderen`, async () => { if (await confirm(`${f.name} verwijderen`, 'Jullie zijn dan geen vrienden meer. Wat al gedeeld is, blijft gedeeld.', 'Verwijderen', true)) attempt(() => cloud.removeFriend(f.id)); }))),
        sent.map((f) => h('div', { class: 'line' }, h('span', {}, model.username(f.addressee), h('small', {}, 'Verzoek verstuurd')), button('Intrekken', () => attempt(() => cloud.removeFriend(f.id)), { kind: 'small' })))) : h('p', { class: 'hint' }, 'Je hebt nog geen vrienden toegevoegd.'),
      button('Vriend toevoegen', addFriend, { ico: 'plus' })),
    h('div', { class: 'row' }, button('Uitloggen', () => signOut(), { ico: 'logout' }), button('Account verwijderen', remove, { kind: 'danger-text' }))) };
}

export function notificationsView() {
  const friends = model.friendRequests(); const shares = model.incoming('pending'); const suggestions = model.openSuggestions();
  const line = (title, sub, yes, no) => h('div', { class: 'line' }, h('span', {}, h('strong', {}, title), sub && h('small', {}, sub)), iconButton('close', `${title} weigeren`, no, { class: 'no' }), iconButton('check', `${title} accepteren`, yes, { class: 'yes' }));
  const actions = [help('Meldingen', 'Hier zie je vriendschapsverzoeken, recepten die iemand met je wil delen en recepten die iemand voorstelt voor jouw boek. Accepteer met het vinkje, weiger met het kruisje.', 'Een geaccepteerd boek of recept staat daarna op de startpagina onder "Gedeeld met mij".')];
  if (!friends.length && !shares.length && !suggestions.length) return { title: 'Meldingen', nav: 'meldingen', actions, body: empty('bell', 'Geen nieuwe meldingen', cloud.account() ? 'Vriendschapsverzoeken en gedeelde recepten verschijnen hier.' : 'Meldingen werken zodra de app met Supabase is verbonden.') };
  return { title: 'Meldingen', nav: 'meldingen', actions, body: h('div', { class: 'narrow stack' },
    friends.length > 0 && [h('h2', { class: 'section' }, 'Vriendschapsverzoeken'), h('div', { class: 'panel rows' }, friends.map((f) => line(model.username(f.requester), null, () => attempt(() => cloud.acceptFriend(f.id), 'Jullie zijn nu vrienden.'), () => attempt(() => cloud.removeFriend(f.id)))))],
    suggestions.length > 0 && [h('h2', { class: 'section' }, 'Voorgestelde recepten'), h('div', { class: 'panel rows' }, suggestions.map((s) => {
      const book = store.get('books', s.book_id);
      return h('div', { class: 'line' }, h('span', {}, h('strong', {}, s.title), h('small', {}, `Van ${model.username(s.sender)} voor ${book?.name || 'je boek'}`), s.note && h('small', {}, `"${s.note}"`)),
        button('Bekijken', () => viewSuggestion(s, book), { kind: 'small' }));
    }))],
    shares.length > 0 && [h('h2', { class: 'section' }, 'Recepten en receptenboeken'), h('div', { class: 'panel rows' }, shares.map((s) => line(s.title, `${s.book_id ? 'Receptenboek' : 'Recept'} van ${model.username(s.owner)}`, async () => {
      if (await attempt(async () => { await cloud.acceptShare(s.id); return true; }, `${s.title} staat nu bij "Gedeeld met mij".`)) await takeUnits({ book: s.book_id && store.get('books', s.book_id), recipe: s.recipe_id && store.get('recipes', s.recipe_id) }, { quiet: true });
    }, () => attempt(() => cloud.removeShare(s.id)))))]) };
}

/** Een voorstel bekijken en daarna in het boek zetten of afwijzen. */
async function viewSuggestion(s, book) {
  const data = model.cleanBundle(s.data);
  const p = model.suggestionPreview(data);
  const answer = await dialog(s.title, (close) => [
    h('p', { class: 'hint' }, `${model.username(s.sender)} stelt dit recept voor in ${book?.name || 'je boek'}. Accepteer je het, dan komt er een kopie in je boek die jij kunt aanpassen.`),
    s.note && h('p', { class: 'pre' }, s.note),
    p ? [ingredientTable(p.comp, { units: unitMap(data.units) }), prepLine(p.version.oven) && h('p', {}, prepLine(p.version.oven)),
      p.version.steps.length > 0 && h('ol', { class: 'steps' }, p.version.steps.map((x) => h('li', {}, x))), p.version.notes && h('p', { class: 'pre' }, p.version.notes)]
      : h('p', { class: 'error-text' }, 'Dit voorstel bevat geen leesbaar recept.'),
    h('div', { class: 'row end' }, button('Afwijzen', () => close('no'), { kind: 'danger-text' }), p && book && button('In boek zetten', () => close('yes'), { kind: 'primary' }))]);
  if (!answer) return;
  const plan = answer === 'yes' ? await unitPlan(data, model.username(s.sender), { copy: true }) : null;
  if (answer === 'yes' && !plan) return;
  await attempt(async () => {
    const accept = answer === 'yes';
    if (!(await cloud.answerSuggestion(s.id, accept))) throw new Error('Dit voorstel is al behandeld.');
    if (accept) await model.cloneIn(data, store.get('books', book.id) || book, plan);
    toast(accept ? `${s.title} staat nu in ${book.name}.` : 'Het voorstel is afgewezen.');
  });
}
