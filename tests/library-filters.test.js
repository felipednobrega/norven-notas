import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../server/database.js';

async function desktop(t) {
  const dir = mkdtempSync(join(tmpdir(), 'elo-library-'));
  const db = openDatabase(join(dir, 'elo.sqlite'), { seed: false });
  db.exec("INSERT INTO notebooks VALUES('personal','Pessoal','purple',1),('work','Trabalho','blue',2)");
  const server = spawn(process.execPath, ['server/index.js', '--production'], {
    env: { ...process.env, ELO_DATA_DIR: dir, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, 'exit');
      server.kill();
      await stopped;
    }
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const port = await new Promise((resolve, reject) => {
    let output = '';
    server.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/ELO_READY:(\d+)/);
      if (match) resolve(match[1]);
    });
    server.once('error', reject);
    server.once('exit', () => reject(new Error('O servidor encerrou antes de iniciar.')));
  });
  async function api(path, options) {
    const res = await fetch('http://127.0.0.1:' + port + '/api' + path, {
      ...options, headers: { 'Content-Type': 'application/json' }
    });
    const value = await res.json();
    assert.ok(res.ok, value.error);
    return value;
  }
  return { db, api };
}

async function mobile(t) {
  const db = new DatabaseSync(':memory:');
  globalThis.window = new EventTarget();
  t.after(() => { db.close(); delete globalThis.window; });
  // Substitute only the native bridge. Run the real mobile schema, queries and routes.
  const bridge = 'data:text/javascript,' + encodeURIComponent(`
    export const Capacitor = { isNativePlatform: () => true };
    export const CapacitorSQLite = {}, Filesystem = {}, Directory = {}, Encoding = {};
    export class SQLiteConnection {
      checkConnectionsConsistency() {}
      isConnection() { return {result: false}; }
    }
  `);
  const { SQLiteConnection } = await import(bridge);
  SQLiteConnection.prototype.createConnection = () => ({
    open() {},
    execute: sql => db.exec(sql),
    query: (sql, values = []) => ({ values: db.prepare(sql).all(...values) }),
    run: (sql, values = []) => db.prepare(sql).run(...values),
    beginTransaction: () => db.exec('BEGIN'),
    commitTransaction: () => db.exec('COMMIT'),
    rollbackTransaction: () => db.exec('ROLLBACK')
  });
  const hooks = registerHooks({
    resolve(name, ctx, next) {
      return name.startsWith('@capacitor') ? { shortCircuit: true, url: bridge } : next(name, ctx);
    }
  });
  try {
    const { mobileApi, initMobileStorage } = await import('../src/mobile/storage.js');
    await initMobileStorage();
    return { db, api: mobileApi };
  } finally {
    hooks.deregister();
  }
}

for (const setup of [desktop, mobile]) {
  test('Biblioteca: filtros, totais e etiquetas em todas as páginas (' + setup.name + ')', { timeout: 30000 }, async t => {
    const { db, api } = await setup(t);
    const create = (kind, title, tags, extra) => api('/notes', {
      method: 'POST',
      body: JSON.stringify({
        notebook_id: 'personal', kind, title, tags, content: kind === 'checklist' ? '[]' : '', ...extra
      })
    });
    const list = query => api('/notes?' + query);
    const ids = async query => (await list(query)).notes.map(n => n.id);
    const attach = db.prepare("INSERT INTO attachments(id,note_id,name,mime,size,created_at) VALUES(?,?,'a.txt','text/plain',1,1)");
    const task = await create('checklist', 'Reunião mensal', ['zeta', 'ação'], { favorite: true });
    const chat = await create('chat', 'Equipe', ['ação'], { notebook_id: 'work' });
    const text = await create('text', 'Rascunho', ['beta']);
    attach.run('1', task.id);
    attach.run('2', task.id);
    attach.run('3', chat.id);
    for (const [field, view] of [['archived', 'archived'], ['deleted', 'trash']]) {
      const note = await create('checklist', view, [view], { favorite: true });
      attach.run(field, note.id);
      await api('/notes/' + note.id, { method: 'PATCH', body: JSON.stringify({ [field]: true }) });
      assert.deepEqual(await ids('view=' + view + '&kind=checklist'), [note.id]);
    }
    const state = await api('/state');
    assert.deepEqual({ ...state.counts }, { all_notes: 3, favorites: 1, archived: 1, trash: 1, tasks: 1, attachments: 2 });
    assert.deepEqual(state.tags, ['ação', 'beta', 'zeta']);
    assert.deepEqual(await ids('view=tasks&kind=checklist&tag=zeta&notebook=personal&q=reuniao'), [task.id]);
    assert.deepEqual(await ids('view=tasks&kind=text'), []);
    assert.deepEqual(await ids('view=favorites&kind=checklist'), [task.id]);
    assert.deepEqual(await ids('view=attachments&kind=chat&notebook=work'), [chat.id]);
    assert.deepEqual(await ids('view=attachments&tag=beta'), []);
    assert.deepEqual(await ids('view=all&kind=text'), [text.id]);
    assert.equal((await list('view=attachments')).total, 2);
    for (let i = 0; i < 61; i++) await create('checklist', 'Lista', []);
    const last = await create('checklist', 'Z', ['extra']);
    const first = await list('view=tasks&sort=title');
    const second = await list('view=tasks&sort=title&offset=60');
    assert.equal(first.notes.length, 60);
    assert.equal(second.total, 63);
    assert.equal(second.notes.at(-1).id, last.id);
    assert.equal(new Set([...first.notes, ...second.notes].map(n => n.id)).size, 63);
    const finalState = await api('/state');
    assert.equal(finalState.counts.tasks, 63);
    assert.deepEqual(finalState.tags, ['ação', 'beta', 'extra', 'zeta']);
    const send=(p,b,method="POST")=>api(p,{method,body:JSON.stringify(b)})
    const folder=await send("/notebooks",{name:"Recibos",parent_id:"personal"})
    assert.equal((await api('/state')).notebooks.find(b=>b.id===folder.id).parent_id,"personal")
    await assert.rejects(send("/notebooks/personal",{name:"Pessoal",parent_id:folder.id},"PATCH"))
    await send("/drafts/personal",{text:"teste",list:true})
    assert.equal((await api("/drafts/personal")).text,"teste")
    await send("/drafts/personal",{})
    assert.equal((await api("/drafts/personal")).text,undefined)
    const target="/notes/"+last.id
    await send(target,{pinned:true},"PATCH")
    assert.equal((await list("view=tasks&sort=title")).notes[0].id,last.id)
    for(let i=0;i<12;i++)await send(target,{title:"Alteração "+i},"PATCH")
    const rows=await api(target+"/history")
    assert.equal(rows.length,10)
    assert.equal(rows[0].title,"Alteração 10")
    await send(target,{title:rows[0].title},"PATCH")
    assert.equal((await api(target)).title,"Alteração 10")
  });
}
