import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
const sql=new DatabaseSync(':memory:');
const files=new Map();
let fileStats=0;
const nativeStatements=[];
globalThis.window=new EventTarget();
globalThis.__eloNativeMock={
 Capacitor:{isNativePlatform:()=>true,convertFileSrc:u=>'native:'+u},CapacitorSQLite:{},Directory:{Data:'data'},Encoding:{UTF8:'utf8'},
 Filesystem:{async stat({path}){fileStats++;if(!files.has(path))throw Error('missing');return{size:Buffer.from(files.get(path),'base64').length};},async getUri({path}){return{uri:path};},async writeFile({path,data}){files.set(path,data);},async readFile({path}){if(!files.has(path))throw Error('missing');return{data:files.get(path)};},async deleteFile({path}){files.delete(path);}},
 SQLiteConnection:class{async checkConnectionsConsistency(){}async isConnection(){return{result:false};}async createConnection(){return{async open(){},async execute(s){for(const statement of s.split(';').map(x=>x.trim()).filter(Boolean)){nativeStatements.push({method:'execute',statement});if(sql.prepare(statement).columns().length)throw Error('Queries can be performed using SQLiteDatabase query or rawQuery methods only.');sql.exec(statement);}},async query(s,v=[]){nativeStatements.push({method:'query',statement:s});return{values:sql.prepare(s).all(...v)};},async run(s,v=[]){let r=sql.prepare(s).run(...v);return{changes:{changes:Number(r.changes)}};},async beginTransaction(){sql.exec('BEGIN');},async commitTransaction(){sql.exec('COMMIT');},async rollbackTransaction(){sql.exec('ROLLBACK');}};}}
};
let source=readFileSync(new URL('../src/mobile/storage.js',import.meta.url),'utf8').replace(/import \{ Capacitor \} from '@capacitor\/core';/,"const {Capacitor}=globalThis.__eloNativeMock;").replace(/import \{ Filesystem, Directory, Encoding \} from '@capacitor\/filesystem';/,"const {Filesystem,Directory,Encoding}=globalThis.__eloNativeMock;").replace(/import \{ CapacitorSQLite, SQLiteConnection \} from '@capacitor-community\/sqlite';/,"const {CapacitorSQLite,SQLiteConnection}=globalThis.__eloNativeMock;");
source=source.replace("from '../../server/organize.js'","from '"+new URL('../server/organize.js',import.meta.url).href+"'");
source=source.replace("from '../reminders/model.js'","from '"+new URL('../src/reminders/model.js',import.meta.url).href+"'");
source=source.replace("from '../profile/model.js'","from '"+new URL('../src/profile/model.js',import.meta.url).href+"'");
source=source.replace("from './startup.js'","from '"+new URL('../src/mobile/startup.js',import.meta.url).href+"'").replaceAll("import('../reminders/native.js')","Promise.resolve(globalThis.__eloNativeNotificationsMock)");
globalThis.__eloNativeNotificationsMock={async syncReminderNotifications(){return{enabled:false};}};
const storage=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const api=storage.mobileApi,post=(p,b)=>api(p,{method:'POST',body:JSON.stringify(b)});
test('mobile alterna contas com bancos e mídias independentes, inclusive para o mesmo ID',async()=>{
 const a=crypto.randomUUID(),b=crypto.randomUUID()
 const original=globalThis.__eloNativeMock.SQLiteConnection
 const databases=new Map()
 const adapter=source.replace('const {CapacitorSQLite,SQLiteConnection}=globalThis.__eloNativeMock;',`
 const CapacitorSQLite={}, SQLiteConnection=class{
   async checkConnectionsConsistency(){}
   async isConnection(){return {result:false}}
   async closeConnection(){}
   async createConnection(name){
     if(!globalThis.testDBs.has(name))globalThis.testDBs.set(name,new globalThis.TestDB(':memory:'))
     const sql=globalThis.testDBs.get(name)
     return {open(){},execute:s=>sql.exec(s),query:(s,v=[])=>({values:sql.prepare(s).all(...v)}),
       run:(s,v)=>({changes:sql.prepare(s).run(...v)}),beginTransaction:()=>sql.exec('BEGIN'),
       commitTransaction:()=>sql.exec('COMMIT'),rollbackTransaction:()=>sql.exec('ROLLBACK')}
   }
 };`)
 globalThis.testDBs=databases;globalThis.TestDB=DatabaseSync
 try{
  const m=await import('data:text/javascript;base64,'+Buffer.from(adapter).toString('base64'))
  for(const id of [a,b]){
    await m.selectMobileSpace(id)
    assert.equal(await m.mobileMediaUrl('same'),'')
    await m.persistMobileMedia('same',{base64:btoa(id)})
    assert.equal((await m.mobileApi('/notes')).total,0)
    await m.mobileApi('/notes',{method:'POST',body:{notebook_id:'personal',title:id}})
    await m.mobileApi('/cloud-state',{method:'POST',body:{owner:id}})
  }
  await assert.rejects(m.mobileApi('/cloud-state',{method:'POST',body:{owner:a}}))
  await m.selectMobileSpace(a)
  assert.equal((await m.mobileApi('/notes')).notes[0].title,a)
  assert.equal((await m.mobileApi('/cloud-state')).owner,a)
  assert.equal(await m.mobileMediaUrl('same'),'native:accounts/'+a+'/media/same')
  assert.equal(atob(files.get('accounts/'+b+'/media/same')),b)
  assert.equal(databases.size,2)
 }finally{
  for(const db of databases.values())db.close()
  delete globalThis.testDBs;delete globalThis.TestDB
  globalThis.__eloNativeMock.SQLiteConnection=original
 }
})
test('native adapter core: SQLite, local notes, TXT dedup, sync authorization, selective saving, backup',async()=>{
 await storage.initMobileStorage();let state=await api('/state');assert.equal(state.notebooks.length,4);
 const note=await post('/notes',{notebook_id:'personal',title:'Inspiração',content:'Ação offline',tags:['pesquisa']});
 assert.equal((await api('/notes?q=inspiracao')).total,1);assert.equal((await api('/notes?tag=pesquisa')).total,1);assert.equal((await api('/notes?tag=pesq')).total,0);
 await assert.rejects(()=>post('/notes',{notebook_id:'personal',kind:'checklist',content:'[1]'}),/tarefas/);
 const text='18/12/2026, 10:00 - Ana: Mensagem um\n18/12/2026, 10:01 - Você: Mensagem dois';
 assert.equal((await post('/import/text',{name:'Grupo',notebook_id:'personal',text})).added,2);
 assert.equal((await post('/import/text',{name:'Grupo',notebook_id:'personal',text})).added,0);
 let messages=(await api('/messages')).messages;
 const kept=await post('/messages/save',{ids:[messages[0].id],notebook_id:'personal',title:'Guardar'});
 assert.equal((await api('/state')).pending,1);assert.equal((await api('/notes/'+kept.id)).total_messages,1);
 const t=Date.now();await storage.applySyncPage({authorized_chat_ids:['approved'],notebooks:[],chats:[{chat_id:'approved',name:'Permitido',notebook_id:'personal'}],messages:[{id:'yes',chat_id:'approved',sender:'Ana',body:'Permitida',sent_at:t},{id:'no',chat_id:'private',sender:'João',body:'Privada',sent_at:t}],cursor:'page1'});
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM messages WHERE id=?').get('no').n,0);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM messages WHERE id=?').get('yes').n,1);
 assert.equal((await storage.getSyncSettings()).cursor,'page1');
 await storage.persistMobileMedia('test-media',{base64:Buffer.from('image').toString('base64')});assert.ok((await storage.mobileMediaUrl('test-media')).startsWith('native:'));
 sql.prepare('INSERT INTO attachments VALUES(?,?,?,?,?,?)').run('test-media',note.id,'image.png','image/png',5,t);
 const backup=await api('/backup');assert.equal(backup.format,'elo-mobile');assert.equal(backup.media.length,1);
 const count=sql.prepare('SELECT COUNT(*) AS n FROM notes').get().n;await post('/backup/restore',backup);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM notes').get().n,count);
 assert.equal((await api('/storage')).integrity,'ok');
 const exported=await api('/notes/'+note.id+'/export');assert.match(exported.text,/Inspiração/);
 await storage.saveSyncSettings({url:'https://example.test',token:'test'});assert.equal((await storage.getSyncSettings()).token,'test');
 await assert.rejects(()=>post('/backup/restore',{format:'desktop',version:1}),/backup Nórven móvel/);
});

test('native reminder API stores agenda offline and includes it in mobile backup',async()=>{
 const note=await post('/notes',{notebook_id:'personal',title:'Nota da agenda',content:'Offline'});
 let r=await post('/reminders',{title:'Lembrete móvel',due_at:Date.now()+60000,note_id:note.id,steps:[{text:'Conferir',done:false}],alarm:false});
 const id=r.id;assert.ok(id);r=await api('/reminders/'+id);assert.equal(r.note_id,note.id);
 r=await api('/reminders/'+id,{method:'PATCH',body:JSON.stringify({steps:[{text:'Conferir',done:true}]})});assert.equal(r.steps[0].done,true);
 let list=await api('/reminders?status=pending');assert.ok(list.reminders.some(x=>x.id===id));
 const backup=await api('/backup');assert.ok(backup.tables.reminders.some(x=>x.id===id));
 await post('/backup/restore',backup);assert.equal((await api('/reminders?status=all')).reminders.filter(x=>x.id===id).length,1);
 await post('/reminders/'+id+'/complete',{due_at:r.due_at});assert.ok(!(await api('/reminders?status=pending')).reminders.some(x=>x.id===id));
 await api('/reminders/'+id,{method:'DELETE'});assert.ok(!(await api('/reminders')).reminders.some(x=>x.id===id));
});

test('native profile remains offline and is included in mobile backup',async()=>{
 let p=await api('/profile');assert.equal(p.name,'');
 p=await api('/profile',{method:'PATCH',body:JSON.stringify({name:'Felipe',nickname:'Fê',email:'felipe@example.com',photo:null})});assert.equal(p.nickname,'Fê');
 assert.equal((await api('/profile')).name,'Felipe');await assert.rejects(()=>api('/profile',{method:'PATCH',body:JSON.stringify({email:'inválido'})}),/e-mail/);
 const backup=await api('/backup');assert.equal(backup.tables.user_profile[0].nickname,'Fê');await post('/backup/restore',backup);assert.equal((await api('/profile')).nickname,'Fê');
});


test('Android startup uses query for row-returning PRAGMAs instead of execSQL',async()=>{
 await storage.initMobileStorage();
 assert.ok(nativeStatements.some(c=>c.method==='query'&&/PRAGMA journal_mode=WAL/i.test(c.statement)));
 assert.ok(nativeStatements.some(c=>c.method==='query'&&/PRAGMA busy_timeout=5000/i.test(c.statement)));
 assert.ok(!nativeStatements.some(c=>c.method==='execute'&&/PRAGMA (journal_mode|busy_timeout)/i.test(c.statement)));
 assert.equal(sql.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
 assert.equal(sql.prepare('PRAGMA busy_timeout').get().timeout,5000);
 const nativeDb=await storage.getMobileDb();
 await assert.rejects(()=>nativeDb.execute('PRAGMA journal_mode=WAL;',false),/query or rawQuery/);
 assert.equal((await api('/storage')).integrity,'ok');
});



test('a stuck notification service cannot block startup state, notes, or profile',async()=>{
 let release,started;const ready=new Promise(resolve=>started=resolve),hold=new Promise(resolve=>release=resolve);
 const original=globalThis.__eloNativeNotificationsMock;
 globalThis.__eloNativeNotificationsMock={async syncReminderNotifications(){started();await hold;return{enabled:false};}};
 const scheduling=storage.refreshMobileReminderNotifications();
 try{
  await ready;
  const {withDeadline}=await import('../src/mobile/startup.js');
  await withDeadline(async()=>{
   assert.equal((await api('/state')).notebooks.length,4);
   assert.ok((await api('/notes')).notes.length>0);
   assert.equal((await api('/profile')).name,'Felipe');
  },'state behind notifications',300);
 }finally{release();await scheduling;globalThis.__eloNativeNotificationsMock=original;}
});

test('an existing database without a schema revision upgrades without losing notes or profile',async()=>{
 const notes=sql.prepare('SELECT * FROM notes ORDER BY id').all();
 const profile=await api('/profile');
 sql.prepare('DELETE FROM settings WHERE key=?').run('schema_revision');
 const upgraded=await import('data:text/javascript;base64,'+Buffer.from(source+'\n// legacy database upgrade').toString('base64'));
 await upgraded.initMobileStorage();
 assert.equal(sql.prepare('SELECT value FROM settings WHERE key=?').get('schema_revision').value,'elo-schema-v5');
 assert.deepEqual(sql.prepare('SELECT * FROM notes ORDER BY id').all(),notes);
 assert.deepEqual(await upgraded.mobileApi('/profile'),profile);
 assert.equal((await upgraded.mobileApi('/storage')).integrity,'ok');
});

test('v4 para v5 cria índice de lembretes sem alterar as notas',async()=>{
 const before=sql.prepare('SELECT * FROM notes ORDER BY id').all()
 sql.exec("DROP INDEX IF EXISTS reminders_note_due; UPDATE settings SET value='elo-schema-v4' WHERE key='schema_revision';")
 const upgraded=await import('data:text/javascript;base64,'+Buffer.from(source+'\n// v4 -> v5').toString('base64'))
 await upgraded.initMobileStorage()
 assert.ok(sql.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='reminders_note_due'").get())
 assert.deepEqual(sql.prepare('SELECT * FROM notes ORDER BY id').all(),before)
})

test('Android -> desktop -> Android: photo, concurrent offline edits, notes, removal and isolation',async t=>{
 const {openDatabase}=await import('../server/database.js')
 const {mergeSnapshot,snapshot}=await import('../server/portable.js')
 const {baseline,reconcile,pull}=await import('../src/cloud/shared.js')
 const {extras}=await import('../server/organize.js')
 const {profileSchema}=await import('../src/profile/model.js')
 const {reminderSchema}=await import('../src/reminders/model.js')
 const fs=await import('node:fs')
 const dir=fs.mkdtempSync((await import('node:path')).join((await import('node:os')).tmpdir(),'norven-'))
 const db=openDatabase(':memory:')
 t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true})})
 db.exec(extras+profileSchema+reminderSchema+'CREATE TABLE attachments(id TEXT PRIMARY KEY,note_id TEXT,name TEXT,mime TEXT,size INTEGER,created_at INTEGER);CREATE TABLE note_messages(note_id TEXT,message_id TEXT,PRIMARY KEY(note_id,message_id));CREATE TABLE dismissed_messages(message_id TEXT PRIMARY KEY);')
 assert.equal(snapshot(db,dir).tables.notes.length,0)
 const owner=crypto.randomUUID()
 await post('/cloud-state',{owner})
 const photo='data:image/png;base64,YWJj'
 await api('/profile',{method:'PATCH',body:{photo}})
 const first=await api('/backup')
 mergeSnapshot(db,dir,first)
 const desktop=snapshot(db,dir)
 assert.equal(desktop.tables.user_profile[0].photo,photo)
 assert.equal(desktop.tables.notes.length,first.tables.notes.length)
 const base=await baseline(first.tables)
 const p=desktop.tables.user_profile[0]
 p.nickname='Notebook'
 p.updated_at+=5000
 const note=desktop.tables.notes[0]
 note.title='Revisada'
 note.updated_at+=5000
 const next='data:image/jpeg;base64,YWJk'
 await api('/profile',{method:'PATCH',body:{photo:next}})
 const phone=await api('/backup')
 await reconcile(phone.tables,desktop.tables,base)
 await assert.rejects(post('/backup/merge',{...desktop,owner:'wrong'}))
 await post('/backup/merge',{...desktop,owner})
 const synced=await api('/backup')
 assert.equal(synced.tables.user_profile[0].photo,next)
 assert.equal(synced.tables.user_profile[0].nickname,'Notebook')
 assert.equal(synced.tables.notes.find(x=>x.id===note.id).title,'Revisada')
 assert.ok(synced.tables.revisions.some(v=>v.note_id===note.id))
 mergeSnapshot(db,dir,synced)
 assert.equal(snapshot(db,dir).tables.user_profile[0].photo,next)
 const prior=await baseline(synced.tables)
 synced.tables.user_profile[0].photo=null
 synced.tables.user_profile[0].updated_at++
 await reconcile(snapshot(db,dir).tables,synced.tables,prior)
 mergeSnapshot(db,dir,synced)
 assert.equal(snapshot(db,dir).tables.user_profile[0].photo,null)
 await assert.rejects(pull({download:()=>new Blob([JSON.stringify({...first,owner:'wrong'})])},{revision:'1'},owner,api,()=>first,base),/workspace/)
})

test('startup with 10,000 attachments avoids scanning files and re-running schema; files load on demand',async()=>{
 const note=sql.prepare('SELECT id FROM notes LIMIT 1').get();
 sql.exec('BEGIN');const insert=sql.prepare('INSERT INTO attachments VALUES(?,?,?,?,?,?)');for(let i=0;i<10000;i++)insert.run('startup-media-'+i,note.id,'photo.jpg','image/jpeg',1,Date.now());sql.exec('COMMIT');
 const before=fileStats,ddlBefore=nativeStatements.filter(c=>c.method==='execute'&&/^CREATE/i.test(c.statement)).length;
 const fresh=await import('data:text/javascript;base64,'+Buffer.from(source+'\n// startup performance regression').toString('base64'));
 await fresh.initMobileStorage();assert.equal(fileStats,before);assert.equal(nativeStatements.filter(c=>c.method==='execute'&&/^CREATE/i.test(c.statement)).length,ddlBefore);
 files.set('media/startup-media-0',Buffer.from('photo').toString('base64'));
 const results=await Promise.all(Array.from({length:5},()=>fresh.mobileMediaUrl('startup-media-0')));assert.ok(results.every(url=>url==='native:media/startup-media-0'));assert.equal(fileStats,before+1);
 assert.equal(await fresh.mobileMediaUrl('startup-media-0'),'native:media/startup-media-0');assert.equal(fileStats,before+1);
});

test('layout local, ordenação, seleção atômica e tarefas no SQLite móvel',async()=>{
 const make=title=>post('/notes',{title,notebook_id:'personal',kind:'text',content:'nota'})
 const a=await make('Manual A'),b=await make('Manual B')
 await post('/layout',{order:[a.id,b.id],hidden:['recent']})
 assert.deepEqual((await api('/layout')).order,[a.id,b.id])
 const rows=await api('/notes?sort=manual&q=Manual')
 assert.equal(rows.notes[0].id,a.id)
 await assert.rejects(post('/notes/batch',{ids:[a.id,'ausente'],action:'favorite'}))
 assert.ok(!(await api('/notes/'+a.id)).favorite)
 await post('/notes/batch',{ids:[a.id,b.id],action:'favorite'})
 assert.ok((await api('/notes/'+b.id)).favorite)
 const before=await api('/task-totals')
 await post('/notes',{title:'Itens',notebook_id:'personal',kind:'checklist',content:JSON.stringify([{text:'Feito',done:true},{text:'Novo',done:false}])})
 const after=await api('/task-totals')
 assert.equal(after.total,before.total+2)
 assert.equal(after.done,before.done+1)
})
