// Bouwstenen voor het scherm. Tekst gaat altijd als tekst in de pagina (nooit als HTML),
// zodat gedeelde recepten van anderen geen code kunnen uitvoeren.

import { sentenceCase } from './domain.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'indeterminate') el[k] = v;
    else if (k === 'vars') Object.entries(v).forEach(([n, x]) => el.style.setProperty(n, x));
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, children);
  return el;
}
function add(el, children) {
  for (const c of children.flat(Infinity)) if (c != null && c !== false && c !== '') el.append(c);
}
export const fill = (el, ...children) => { el.replaceChildren(); add(el, children); return el; };

// ---------- iconen (24x24, lijn) ----------
const ICONS = {
  menu: 'M4 6h16M4 12h16M4 18h16', more: 'M5 12h.01M12 12h.01M19 12h.01', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5',
  book: 'M5 4.5A1.5 1.5 0 0 1 6.500 3H19v15H6.500A1.500 1.500 0 0 0 5 19.500V4.500zM5 19.500A1.500 1.500 0 0 0 6.500 21H19v-3M9 7.500h6',
  list: 'M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01', tag: 'M4 4h7.500L20 12.500 12.500 20 4 11.500zM8 8h.01',
  archive: 'M4 8h16v11H4zM3 4h18v4H3zM10 12h4', bell: 'M6 10a6 6 0 0 1 12 0c0 5 2 6.500 2 6.500H4S6 15 6 10zM10 20h4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c.8-3.700 3.800-5.500 7.500-5.500s6.700 1.800 7.500 5.500', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6', logout: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', scale: 'M4 20h16M12 4v16M6 7h12M6 7l-3 7h6zM18 7l-3 7h6z',
  transfer: 'M8 4v13M4.500 13.500L8 17l3.500-3.500M16 20V7M12.500 10.500L16 7l3.500 3.500', edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  share: 'M12 15V4M8 7.500L12 4l4 3.500M6 11H5v9h14v-9h-1', trash: 'M5 7h14M10 11v6M14 11v6M6.500 7l1 13h9l1-13M9 7V4h6v3', restore: 'M4 11a8 8 0 1 1 2.500 6.500M4 5v6h6',
  filter: 'M4 6h16M7 12h10M10 18h4', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', oven: 'M4 4h16v16H4zM4 9h16M7.500 12.500h9v4h-9zM8 6.500h.01M12 6.500h.01M16 6.500h.01',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeoff: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 20L20 4',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', star: 'M12 4l2.500 5.200 5.500.8-4 4 1 5.600-5-2.700-5 2.700 1-5.600-4-4 5.500-.8z', info: 'M12 11v6M12 7.500h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
};
const NS = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', `icon i-${name}`); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name]); svg.append(p);
  return svg;
}
export const button = (label, onclick, { kind = '', ico, type = 'button', ...rest } = {}) =>
  h('button', { type, class: `btn ${kind}`, onclick, ...rest }, ico && icon(ico), h('span', {}, label));
export const iconButton = (ico, label, onclick, props = {}) =>
  h('button', { type: 'button', ...props, class: `icon-btn ${props.class || ''}`, 'aria-label': label, title: label, onclick }, icon(ico));

// ---------- melding onderin ----------
let toastTimer;
function hideToast() { const box = document.getElementById('toast'); clearTimeout(toastTimer); box.hidden = true; box.hidePopover?.(); }
export function toast(text, { action, onaction, error = false } = {}) {
  const box = document.getElementById('toast');
  clearTimeout(toastTimer);
  fill(box, h('span', {}, text), action && h('button', { type: 'button', onclick: () => { hideToast(); onaction(); } }, action));
  box.className = error ? 'toast error' : 'toast';
  box.hidden = false;
  // Opnieuw tonen zet de melding boven een eventueel open venster.
  if (box.showPopover) { box.hidePopover(); box.showPopover(); }
  toastTimer = setTimeout(hideToast, action || error ? 8000 : 3500);
}

// ---------- vensters ----------
/** Opent een venster; build(close) geeft de inhoud. Belofte met de waarde van close(waarde). */
export function dialog(title, build, { wide = false } = {}) {
  return new Promise((resolve) => {
    let result;
    const el = h('dialog', { class: wide ? 'dialog wide' : 'dialog', 'aria-label': title });
    const close = (v) => { result = v; el.close(); };
    add(el, [h('header', { class: 'dialog-head' }, h('h2', {}, title), iconButton('close', 'Sluiten', () => close()))]);
    add(el, [h('div', { class: 'dialog-body' }, build(close))]);
    el.addEventListener('close', () => { el.remove(); resolve(result); });
    let downOutside = false;
    el.addEventListener('pointerdown', (e) => { downOutside = e.target === el; });
    el.addEventListener('click', (e) => { if (e.target === el && downOutside) close(); });
    document.body.append(el);
    el.showModal();
  });
}
export const confirm = (title, text, yes = 'Doorgaan', danger = false) => dialog(title, (close) => [
  h('p', {}, text),
  h('div', { class: 'row end' }, button('Annuleren', () => close(false)), button(yes, () => close(true), { kind: danger ? 'danger' : 'primary', autofocus: true })),
]);
/** Kies uit een paar opties: [{value, label, text, danger}] */
export const choose = (title, text, options) => dialog(title, (close) => [
  text && h('p', {}, text),
  h('div', { class: 'choices' }, options.map((o) => h('button', { type: 'button', class: `choice ${o.danger ? 'danger' : ''}`, onclick: () => close(o.value) },
    h('strong', {}, o.label), o.text && h('span', {}, o.text)))),
  h('div', { class: 'row end' }, button('Annuleren', () => close())),
]);
/** Formulier in een venster; onsubmit mag een Error gooien, die wordt getoond. */
export const formDialog = (title, build, { submit = 'Opslaan', onsubmit }) => dialog(title, (close) => {
  const error = h('p', { class: 'error-text', role: 'alert' });
  return h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const btn = e.submitter; if (btn) btn.disabled = true;
    try { error.textContent = ''; close((await onsubmit(e.target)) ?? true); } catch (x) { error.textContent = x.message; } finally { if (btn) btn.disabled = false; }
  } }, build(), error, h('div', { class: 'row end' }, button('Annuleren', () => close()), button(submit, null, { kind: 'primary', type: 'submit' })));
});

export function help(title, ...paragraphs) {
  return iconButton('info', `Uitleg: ${title}`, () => dialog(title, () => paragraphs.map((p) =>
    (Array.isArray(p) ? h('ul', {}, p.map((x) => h('li', {}, x))) : h('p', {}, p)))), { class: 'help' });
}

// ---------- keuzemenu ("...") ----------
export function menuButton(label, items, { ico = 'more', cls = '' } = {}) {
  const btn = iconButton(ico, label, () => {
    const old = document.querySelector('.menu');
    if (old) { old.remove(); if (old.owner === btn) return; }
    const menu = h('div', { class: 'menu', role: 'menu' }, items().filter(Boolean).map((i) =>
      h('button', { type: 'button', role: 'menuitem', class: i.danger ? 'danger' : '', onclick: () => { done(); i.run(); } }, icon(i.ico), i.label)));
    menu.owner = btn;
    hideToast(); // anders ligt een melding over het menu heen
    const done = () => { menu.remove(); btn.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', outside, true); removeEventListener('hashchange', done); };
    const outside = (e) => { if (!menu.contains(e.target) && !btn.contains(e.target)) done(); };
    menu.addEventListener('keydown', (e) => {
      const all = [...menu.children]; const i = all.indexOf(document.activeElement);
      if (e.key === 'Escape') { done(); btn.focus(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); all[(i + 1) % all.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); all[(i - 1 + all.length) % all.length].focus(); }
    });
    document.body.append(menu);
    const b = btn.getBoundingClientRect(); const m = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(b.right - m.width, innerWidth - m.width - 8)) + scrollX}px`;
    menu.style.top = `${(b.bottom + m.height + 8 > innerHeight && b.top > m.height ? b.top - m.height - 4 : b.bottom + 4) + scrollY}px`;
    btn.setAttribute('aria-expanded', 'true');
    addEventListener('pointerdown', outside, true); addEventListener('hashchange', done);
    menu.firstChild.focus({ preventScroll: true });
  }, { class: cls, 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
  return btn;
}

// ---------- formulieren ----------
let n = 0;
export function field(label, input, { hint, help: helpBtn } = {}) {
  const target = input.matches('input, select, textarea') ? input : input.querySelector('input'); // ook bij een veld met "g" erachter
  const id = target.id || (target.id = `veld-${++n}`);
  return h('div', { class: 'field' }, h('div', { class: 'label-row' }, h('label', { for: id }, label), helpBtn), input, hint && h('small', { class: 'hint' }, hint));
}
// Tekstvelden beginnen zinnen met een hoofdletter; namen, wachtwoorden, zoeken en getallen niet.
export const input = (props = {}) => h('input', { type: 'text', autocomplete: 'off', autocapitalize: props.type || props.inputmode ? null : 'sentences', ...props });
// Een telefoon regelt dit via autocapitalize; dit doet hetzelfde bij een gewoon toetsenbord.
// Wie de hoofdletter wist en opnieuw typt, houdt de kleine letter.
let erased = false;
document.addEventListener('input', (e) => {
  const el = e.target; const typed = e.inputType === 'insertText' && !e.isComposing && e.data?.length === 1;
  if (typed && !erased && el.getAttribute('autocapitalize') === 'sentences') {
    const at = el.selectionStart; const letter = sentenceCase(el.value.slice(0, at - 1), e.data);
    if (letter !== e.data) el.setRangeText(letter, at - 1, at, 'end');
  }
  erased = !!e.inputType?.startsWith('delete');
}, true);
/** Telefoon: zolang het toetsenbord open is, blijft de opslaanbalk onder aan het formulier in plaats van boven het toetsenbord. */
export function watchKeyboard() {
  const vv = window.visualViewport;
  if (!vv || !matchMedia('(pointer: coarse)').matches) return;
  const typing = () => document.activeElement?.matches('textarea, input:not([type=checkbox], [type=range], [type=date], [type=file])');
  const height = () => vv.height * vv.scale; // ook juist als er is ingezoomd
  const set = (on) => document.body.classList.toggle('keyboard', on);
  let full = height(); let width = innerWidth; let timer;
  const check = () => {
    if (innerWidth !== width) { width = innerWidth; full = Math.max(innerHeight, height()); } // gedraaid
    full = Math.max(full, height());
    set(typing() && full - height() > 120);
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(check, 700); }; // na de animatie, of als er geen toetsenbord komt
  vv.addEventListener('resize', later);
  document.addEventListener('focusin', () => { if (typing()) { set(true); later(); } });
  document.addEventListener('focusout', later);
}
/** Wachtwoordveld met een oogje. Geeft {input, el} terug. */
export function password(props = {}) {
  const el = input({ type: 'password', ...props });
  const eye = iconButton('eye', 'Wachtwoord tonen', () => {
    const show = el.type === 'password';
    el.type = show ? 'text' : 'password';
    eye.replaceChildren(icon(show ? 'eyeoff' : 'eye'));
    eye.title = show ? 'Wachtwoord verbergen' : 'Wachtwoord tonen'; eye.setAttribute('aria-label', eye.title);
    el.focus();
  });
  el.setAttribute('autocapitalize', 'none'); el.setAttribute('spellcheck', 'false');
  return { input: el, el: h('div', { class: 'password' }, el, eye) };
}
export const number = (props = {}) => input({ inputmode: 'decimal', class: 'num', ...props });
export const suffix = (el, text) => h('div', { class: 'suffix' }, el, h('span', { 'aria-hidden': 'true' }, text));
export const select = (options, value, onchange, props = {}) => {
  const el = h('select', { ...props, onchange: (e) => onchange?.(e.target.value) }, options.map((o) => {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    return h('option', { value: v }, l);
  }));
  el.value = value;
  return el;
};
export const toggle = (label, checked, onchange, helpBtn) => {
  const box = h('input', { type: 'checkbox', role: 'switch', class: 'switch', checked, onchange: (e) => onchange?.(e.target.checked) });
  return h('div', { class: 'toggle-row' }, h('label', {}, h('span', {}, label), box), helpBtn);
};
export function segmented(name, options, value, onchange) {
  return h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': name }, options.map(([v, label, sub]) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), onclick: () => onchange(v) }, h('span', {}, label), sub && h('small', {}, sub))));
}
export function autoGrow(area) {
  const fit = () => { area.style.height = 'auto'; area.style.height = `${area.scrollHeight + 2}px`; };
  area.addEventListener('input', fit);
  requestAnimationFrame(fit);
  return area;
}
export const textarea = (props = {}) => autoGrow(h('textarea', { rows: 2, autocapitalize: 'sentences', ...props }));
export function stars(rating, { empty = false } = {}) {
  if (!rating && !empty) return null;
  return h('span', { class: 'stars', role: 'img', 'aria-label': `${String(rating).replace('.', ',')} van 5 sterren`, vars: { '--fill': `${(rating / 5) * 100}%` } }, '★★★★★');
}

// ---------- verslepen ----------
/** Maakt kinderen van list versleepbaar met hun .grip; ook met pijltjestoetsen. */
export function sortable(list, onchange) {
  const swap = (el, dir) => {
    const other = dir < 0 ? el.previousElementSibling : el.nextElementSibling;
    if (!other) return false;
    if (dir < 0) el.after(other); else el.before(other); // de buur verplaatsen, zodat het gepakte item blijft staan
    return true;
  };
  list.addEventListener('keydown', (e) => {
    const grip = e.target.closest?.('.grip');
    if (!grip || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    if (swap([...list.children].find((c) => c.contains(grip)), e.key === 'ArrowUp' ? -1 : 1)) onchange();
  });
  list.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.grip');
    if (!grip || e.button) return;
    e.preventDefault();
    const el = [...list.children].find((c) => c.contains(grip));
    let y = e.clientY; let origin = y; let moved = false; let frame;
    el.classList.add('dragging');
    const update = () => {
      for (;;) {
        const r = el.getBoundingClientRect(); const mid = r.top + r.height / 2;
        const p = el.previousElementSibling?.getBoundingClientRect(); const q = el.nextElementSibling?.getBoundingClientRect();
        const dir = p && mid < p.top + p.height / 2 ? -1 : q && mid > q.top + q.height / 2 ? 1 : 0;
        if (!dir) break;
        const before = el.offsetTop; swap(el, dir); moved = true;
        origin += el.offsetTop - before;
        el.style.transform = `translateY(${y - origin}px)`;
      }
    };
    const move = (ev) => { y = ev.clientY; el.style.transform = `translateY(${y - origin}px)`; update(); };
    const scroll = () => {
      const speed = y < 90 ? -8 : y > innerHeight - 90 ? 8 : 0;
      if (speed) {
        const was = scrollY; scrollBy(0, speed); origin -= scrollY - was;
        el.style.transform = `translateY(${y - origin}px)`; update();
      }
      frame = requestAnimationFrame(scroll);
    };
    const end = () => {
      cancelAnimationFrame(frame); el.classList.remove('dragging'); el.style.transform = '';
      ['pointermove', 'pointerup', 'pointercancel'].forEach((t, i) => removeEventListener(t, i ? end : move));
      if (moved) onchange();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    frame = requestAnimationFrame(scroll);
  });
}

// ---------- overig ----------
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); } catch {
    const area = h('textarea', { value: text, class: 'offscreen' });
    (document.querySelector('dialog[open]') || document.body).append(area); area.select();
    const ok = document.execCommand('copy'); area.remove();
    if (!ok) { toast('Kopiëren is niet gelukt.', { error: true }); return; }
  }
  toast('Gekopieerd naar het klembord.');
}
export const empty = (ico, title, text, ...actions) => h('div', { class: 'empty' }, icon(ico), h('h2', {}, title), h('p', {}, text), h('div', { class: 'row center' }, actions));
export const go = (path) => { location.hash = `#/${path}`; };
/** Voert een actie uit en toont een fout als melding. */
export const attempt = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); return r ?? true; } catch (e) { toast(e.message, { error: true }); return false; } };
