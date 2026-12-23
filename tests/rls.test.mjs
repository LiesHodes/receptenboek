// Draait supabase/schema.sql in een echte Postgres (PGlite) en controleert de toegangsregels.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID as id } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { pgcrypto } });
const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const [anna, bob, eve] = [id(), id(), id()];
const P = '{"mode":"percent"}';

/** Voert sql uit zoals de API dat doet: met rol en ingelogde gebruiker, in een eigen transactie. */
async function as(user, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.uid', $1, true)`, [user || '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return (await tx.query(sql, params)).rows;
  });
}
const count = async (user, table) => (await as(user, `select * from public.${table}`)).length;
const denied = (p) => assert.rejects(p, /permission denied|row-level security/);

const book = id(); const base = id(); const ice = id(); const secret = id(); const iceV = id();
before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create schema auth; create schema extensions;
    create table auth.users (id uuid primary key, email text, encrypted_password text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    -- Supabase geeft nieuwe tabellen en functies standaard brede rechten; het script moet die zelf inperken.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  await db.exec(schema);
  await db.exec(schema); // moet herhaalbaar zijn
  for (const [u, n] of [[anna, 'Anna'], [bob, 'Bob'], [eve, 'Eve']]) {
    await db.query(`insert into auth.users values ($1, $2, extensions.crypt('geheim123', extensions.gen_salt('bf', 4)), $3)`,
      [u, `${n.toLowerCase()}@voorbeeld.nl`, { username: n }]);
  }
  await as(anna, `insert into books (id, owner, name, portions) values ($1, $2, 'IJs', $3)`, [book, anna, P]);
  await as(anna, `insert into recipes (id, owner, book_id, name, is_base) values ($1,$4,$5,'Basis',true), ($2,$4,$5,'Vanille',false), ($3,$4,$5,'Geheim',false)`, [base, ice, secret, anna, book]);
  await as(anna, `insert into recipe_versions (id, owner, recipe_id, base_recipe_id) values ($1,$2,$3,$4)`, [iceV, anna, ice, base]);
  await as(anna, `insert into recipe_versions (id, owner, recipe_id) values ($1,$2,$3)`, [id(), anna, base]);
});

test('niemand anders ziet of wijzigt eigen gegevens', async () => {
  for (const t of ['books', 'recipes', 'recipe_versions']) assert.equal(await count(bob, t), 0, t);
  await as(bob, `update books set name = 'gehackt'`);
  await as(bob, `delete from recipes`);
  assert.equal((await as(anna, 'select name from books'))[0].name, 'IJs');
  assert.equal(await count(anna, 'recipes'), 3);
  await denied(as(bob, `insert into books (id, owner, name, portions) values ($1,$2,'x',$3)`, [id(), anna, P]));
  await denied(as(bob, `insert into recipes (id, owner, book_id, name) values ($1,$2,$3,'x')`, [id(), bob, book]));
});
test('bezoekers zonder account kunnen niets', async () => {
  for (const t of ['profiles', 'books', 'recipes', 'recipe_versions', 'units', 'list_items', 'friendships', 'shares', 'suggestions', 'app_heartbeat', 'login_attempts']) await denied(as(null, `select * from public.${t}`));
  for (const f of [`find_user('bob')`, `delete_account()`, `send_friend_request('bob')`]) await denied(as(null, `select public.${f}`));
  await denied(as(bob, `select public.find_user('anna')`));
  assert.ok((await as(null, 'select public.keep_alive() t'))[0].t);
  assert.equal((await as(null, `select public.username_available('ANNA') a`))[0].a, false);
});
test('inloggen met gebruikersnaam lekt geen e-mailadres en remt gokken af', async () => {
  const login = async (n, p) => (await as(null, 'select public.resolve_login($1,$2) m', [n, p]))[0].m;
  assert.equal(await login('anna', 'geheim123'), 'anna@voorbeeld.nl');
  assert.equal(await login('niemand', 'x'), null);
  for (let i = 0; i < 10; i += 1) assert.equal(await login('eve', 'fout'), null);
  await assert.rejects(login('eve', 'geheim123'), /Te veel pogingen/);
});
test('één recept delen: pas na accepteren, met basis, zonder de rest', async () => {
  await as(anna, `select public.share_item('BOB@voorbeeld.nl', null, $1)`, [ice]);
  assert.equal(await count(bob, 'recipes'), 0);
  const [s] = await as(bob, 'select * from shares');
  await as(eve, 'select public.accept_share($1)', [s.id]);
  await denied(as(bob, `update shares set status = 'accepted'`));
  assert.equal(await count(bob, 'recipes'), 0);
  await as(bob, 'select public.accept_share($1)', [s.id]);
  assert.deepEqual((await as(bob, 'select name from recipes order by name')).map((r) => r.name), ['Basis', 'Vanille']);
  assert.equal(await count(bob, 'recipe_versions'), 2);
  assert.equal(await count(bob, 'books'), 0);
  assert.equal(await count(eve, 'recipes'), 0);
  await as(bob, `update recipes set name = 'x'`);
  assert.equal((await as(anna, 'select name from recipes where id = $1', [ice]))[0].name, 'Vanille');
  assert.equal(await count(bob, 'profiles'), 2);
  await assert.rejects(as(anna, `select public.share_item('bob', null, $1)`, [ice]), /al met deze persoon/);
  await assert.rejects(as(bob, `select public.share_item('eve', null, $1)`, [ice]), /eigen recepten/);
  // Via een eigen recept naar andermans recept verwijzen mag niet
  const [bb, br] = [id(), id()];
  await as(bob, `insert into books (id, owner, name, portions) values ($1,$2,'B',$3)`, [bb, bob, P]);
  await as(bob, `insert into recipes (id, owner, book_id, name) values ($1,$2,$3,'B')`, [br, bob, bb]);
  await denied(as(bob, `insert into recipe_versions (id, owner, recipe_id, base_recipe_id) values ($1,$2,$3,$4)`, [id(), bob, br, secret]));
  await denied(as(bob, `insert into recipe_versions (id, owner, recipe_id) values ($1,$2,$3)`, [id(), bob, ice]));
  await as(anna, 'delete from shares');
  assert.equal(await count(bob, 'recipes'), 1);
});
test('boek delen en archiveren', async () => {
  await as(anna, `select public.share_item('bob', $1)`, [book]);
  await as(bob, 'select public.accept_share(id) from shares');
  assert.equal((await as(bob, 'select * from recipes where owner = $1', [anna])).length, 3);
  await as(anna, 'update books set archived_at = now()');
  assert.equal((await as(bob, 'select * from recipes where owner = $1', [anna])).length, 0);
  await as(anna, 'update books set archived_at = null');
});
test('recept voorstellen voor een gedeeld boek', async () => {
  const suggest = (u, d = '{"recipes":[]}') => as(u, `select public.suggest_recipe($1, 'Kaneel', 'lekker', $2::jsonb)`, [book, d]);
  await assert.rejects(suggest(eve), /niet meer met je gedeeld/);
  await assert.rejects(suggest(bob, JSON.stringify({ x: 'a'.repeat(300001) })), /te groot/);
  await suggest(bob);
  const [s] = await as(anna, 'select * from suggestions');
  assert.deepEqual([s.title, s.owner, s.sender, s.status], ['Kaneel', anna, bob, 'pending']);
  assert.equal(await count(eve, 'suggestions'), 0);
  const answer = async (u) => (await as(u, 'select public.answer_suggestion($1, true) ok', [s.id]))[0].ok;
  assert.equal(await answer(bob), false); // de afzender kan zijn eigen voorstel niet goedkeuren
  await denied(as(bob, `update suggestions set status = 'accepted'`));
  await denied(as(bob, `insert into suggestions (book_id, owner, sender, title, data) values ($1,$2,$3,'x','{}')`, [book, anna, bob]));
  assert.equal(await answer(anna), true);
  assert.equal(await answer(anna), false);
  assert.equal((await as(bob, 'select status from suggestions'))[0].status, 'accepted');
});
test('vriendschapsverzoeken', async () => {
  const ask = (u, n) => as(u, 'select public.send_friend_request($1) s', [n]);
  assert.equal((await ask(anna, 'bob'))[0].s, 'pending');
  await assert.rejects(ask(anna, 'bob'), /al verstuurd/);
  await assert.rejects(ask(anna, 'anna'), /zelf/);
  await assert.rejects(ask(anna, 'niemand'), /Geen gebruiker/);
  const [f] = await as(bob, 'select * from friendships');
  await as(anna, 'select public.accept_friend($1)', [f.id]);
  assert.equal((await as(bob, 'select status from friendships'))[0].status, 'pending');
  assert.equal((await ask(bob, 'anna'))[0].s, 'accepted');
  assert.equal(await count(eve, 'friendships'), 0);
});
test('een gebruikte basis kan niet weg, een heel boek en account wel', async () => {
  await assert.rejects(as(anna, 'delete from recipes where id = $1', [base]), /foreign key/);
  await as(bob, `update profiles set username = 'Bobby'`);
  await denied(as(bob, `update profiles set id = $1`, [id()]));
  await assert.rejects(as(bob, `update profiles set username = 'anna'`), /unique/);
  await as(anna, 'delete from books where id = $1', [book]);
  assert.equal(await count(anna, 'recipe_versions'), 0);
  await as(bob, 'select public.delete_account()');
  assert.equal((await db.query('select * from books')).rows.length, 0);
});
