// Bewaakt de repository: geen geheime sleutels, en een volledige offline-lijst.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const role = (jwt) => { try { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url')).role; } catch { return null; } };

test('config.json bevat alleen een publieke sleutel', () => {
  const { supabaseUrl: url, supabaseKey: k } = JSON.parse(read('app/config.json'));
  if (!url && !k) return;
  assert.match(url, /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/, 'supabaseUrl moet er zo uitzien: https://jouwproject.supabase.co');
  assert.ok(k.startsWith('sb_publishable_') || role(k) === 'anon', 'supabaseKey moet de publishable (of anon) key zijn, nooit een secret key');
});
test('nergens in de repository staat een geheime sleutel', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter((f) => f && !/\.(png|woff2)$/.test(f));
  for (const f of files) {
    const text = read(f);
    assert.doesNotMatch(text, /sb_secret_[A-Za-z0-9_-]{10,}|sbp_[a-f0-9]{30,}|postgres(ql)?:\/\/[^\s:]+:[^\s@[]+@/, f);
    for (const [jwt] of text.matchAll(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g)) assert.notEqual(role(jwt), 'service_role', f);
  }
});
test('de service worker bewaart alle bestanden van de app', () => {
  const listed = [...read('app/sw.js').matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
  const all = readdirSync(new URL('app/', root), { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
    .map((e) => `${e.parentPath ?? e.path}/${e.name}`.split('/app/').pop().replace(/^\//, ''));
  const wanted = all.filter((f) => !['index.html', 'sw.js', 'fonts/LICENSE.txt', 'icons/icon-maskable-512.png'].includes(f));
  assert.deepEqual(wanted.filter((f) => !listed.includes(f)), []);
  assert.deepEqual(listed.filter((f) => !all.includes(f)), []);
});
