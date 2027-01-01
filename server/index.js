import {taskTotals,placeCards,layoutRows,manualOrder,previewColumns,batchOperation,portableColumns,extras,extraColumns,validParent,parents,history,edits} from './organize.js';
import {installPortable} from './portable.js';
import express from 'express';
import multer from 'multer';
import archiver from 'archiver';
import unzipper from 'unzipper';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, existsSync, statSync, writeFileSync, readFileSync, unlinkSync, createReadStream, createWriteStream } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { openDatabase, createNote, mapNote, transaction, upsertChat, saveMessages, parseWhatsAppText, searchQuery } from './database.js';
import { WhatsAppService } from './whatsapp.js';
import {installProfileRoutes} from './profile-store.js';
import {profileColumns,validateProfile} from '../src/profile/model.js';
import { installReminderRoutes, reminderColumns, validateReminder, mapReminder } from './reminder-store.js';
import { createSyncRouter, startSyncService } from './sync-service.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baseDir = process.env.ELO_DATA_DIR || join(root, 'data');
let server;
// Um roteador por biblioteca. Nunca reutilizar db, pasta de mídia ou listeners
// da conta anterior após a troca de espaço.
async function openSpace(scope){
const dataDir = scope ? join(baseDir,'accounts',scope) : baseDir;
for (const dir of ['media','temp']) mkdirSync(join(dataDir, dir), { recursive: true });
const db = openDatabase(join(dataDir, 'elo.sqlite'),{samples:!scope});
db.exec(`CREATE TABLE IF NOT EXISTS note_messages(note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,PRIMARY KEY(note_id,message_id));
CREATE INDEX IF NOT EXISTS note_messages_message ON note_messages(message_id);
CREATE TABLE IF NOT EXISTS dismissed_messages(message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY,note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS attachments_note ON attachments(note_id);`);
const app = express.Router();
const clients = new Set();
let generation=0;
function emit(event, value) { if(event==='changed')generation++; for (const client of clients) client.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`); }
const reminderStore=installReminderRoutes(app,db,emit);
installProfileRoutes(app,db,emit);
const wa = new WhatsAppService(db, dataDir, emit);
const syncManager = createSyncRouter(db,dataDir,emit,{origins:['capacitor://localhost','https://localhost',...(process.env.ELO_SYNC_ORIGINS||'').split(',').filter(Boolean)]});
syncManager.bindWhatsApp(wa);
let syncListener={enabled:false,close:async()=>{}},syncError=null;
try{syncListener=await startSyncService(syncManager);}catch(error){syncError=error.message;console.error('Sincronização desativada: '+syncError);}
const syncStatus=()=>({enabled:syncListener.enabled,url:process.env.ELO_SYNC_PUBLIC_URL||null,error:syncError,...syncManager.status()});
app.get('/api/sync/status',(_req,res)=>res.json(syncStatus()));
app.post('/api/sync/pair',(req,res)=>{
 if(!syncListener.enabled)return res.status(409).json({error:'O serviço vinculado ainda não foi configurado. Configure um endereço HTTPS e inicie a ponte de sincronização.'});
 const url=process.env.ELO_SYNC_PUBLIC_URL;
 if(!url||!url.startsWith('https://'))return res.status(409).json({error:'Configure ELO_SYNC_PUBLIC_URL com o endereço HTTPS acessível pelo celular.'});
 res.json({...syncManager.createPairing({name:req.body?.name}),enabled:true,url});
});
app.get('/api/sync/devices',(_req,res)=>res.json({devices:syncManager.listDevices()}));
app.delete('/api/sync/devices/:id',(req,res)=>res.json(syncManager.revokeDevice(req.params.id)));
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const string = (s, max = 500) => typeof s === 'string' && s.length <= max;
function validateChecklist(kind, content) {
  if (kind !== 'checklist') return;
  let list; try { list = JSON.parse(content || '[]'); } catch { throw fail('Lista de tarefas inválida.'); }
  if (!Array.isArray(list) || list.length > 10000 || list.some(item => !item || !string(item.text,10000) || typeof item.done !== 'boolean')) throw fail('Lista de tarefas inválida.');
}
const uuid = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const notebookExists = id => !!db.prepare('SELECT id FROM notebooks WHERE id=?').get(id);
const getNote = id => { const n = mapNote(db.prepare('SELECT * FROM notes WHERE id=?').get(id)); if (!n) throw fail('Nota não encontrada.',404); return n; };
const notify = () => emit('changed', {});
const upload = multer({ defParamCharset: 'utf8', dest: join(dataDir, 'temp'), limits: { fileSize: 300 * 1024 * 1024, files: 10 } });
const safeUnlink = p => { try { unlinkSync(p); } catch {} };

app.get('/api/events', (req,res) => {
  res.writeHead(200, { 'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive' });
  res.write(`event: whatsapp\ndata: ${JSON.stringify(wa.status())}\n\n`); clients.add(res);
  const timer = setInterval(() => res.write(': heartbeat\n\n'),25000);
  req.on('close',() => { clients.delete(res); clearInterval(timer); });
});
db.exec('CREATE TABLE IF NOT EXISTS norven_device (id INTEGER PRIMARY KEY, binding TEXT NOT NULL)');
const binding=()=>JSON.parse(db.prepare('SELECT binding FROM norven_device WHERE id=1').get()?.binding||'{}');
db.exec(extras);
app.get('/api/task-totals',(req,res)=>res.json(db.prepare(taskTotals).get()))
app.get('/api/layout',(req,res)=>res.json(JSON.parse(db.prepare("SELECT value FROM local_layout WHERE id='ui'").get()?.value||'{}')))
app.post('/api/layout',(req,res)=>{
  const rows=layoutRows(req.body)
  transaction(db,()=>{
    const current=JSON.parse(db.prepare("SELECT value FROM local_layout WHERE id='ui'").get()?.value||'{}')
    if(JSON.stringify(current.order)!==JSON.stringify(rows)){
      db.exec('DELETE FROM local_positions')
      db.prepare(placeCards).run(JSON.stringify(rows))
    }
    db.prepare("INSERT OR REPLACE INTO local_layout VALUES('ui',?)").run(JSON.stringify({...req.body,order:rows}))
  })
  res.json({ok:true})
})
app.post('/api/notes/batch',(req,res)=>{
  const op=batchOperation(req.body)
  transaction(db,()=>{
    if(db.prepare('SELECT count(*) AS n FROM notes WHERE '+op.filter).get(...op.ids).n!==op.ids.length)throw fail('A seleção mudou. Atualize a lista.')
    db.prepare(op.sql).run(...op.args)
  })
  notify();res.json({ok:true})
})
app.get('/api/drafts/:id',(req,res)=>res.json(JSON.parse(db.prepare('SELECT body FROM local_drafts WHERE book_id=?').get(req.params.id)?.body||'{}')));
app.post('/api/drafts/:id',(req,res)=>{
  if(req.body.text)db.prepare('INSERT OR REPLACE INTO local_drafts VALUES(?,?)').run(req.params.id,JSON.stringify(req.body))
  else db.prepare('DELETE FROM local_drafts WHERE book_id=?').run(req.params.id)
  res.json({ok:true})
})
app.get('/api/notes/:id/history',(req,res)=>res.json(db.prepare(history).all(req.params.id)))
installPortable(app,db,join(dataDir,'media'),binding,notify,()=>generation);
app.get('/api/cloud-state', (req,res)=>res.json(binding()));
app.get('/api/local-content',(_req,res)=>res.json({exists:!scope&&!binding().owner&&
  ['notes','messages','attachments','user_profile','reminders','local_drafts'].some(t=>!!db.prepare('SELECT 1 FROM '+t+' LIMIT 1').get())}));
app.post('/api/cloud-state', (req,res)=>{
  const current=binding();
  if(!req.body?.owner || (scope && req.body.owner!==scope) || (current.owner && current.owner!==req.body.owner))return res.sendStatus(409);
  db.prepare('INSERT OR REPLACE INTO norven_device VALUES(1,?)').run(JSON.stringify(req.body));
  res.json(req.body);
});
app.get('/api/state', (req,res) => {
  const notebooks = db.prepare('SELECT b.*,(SELECT parent_id FROM folders WHERE book_id=b.id) AS parent_id,COUNT(n.id) AS count FROM notebooks b LEFT JOIN notes n ON n.notebook_id=b.id AND n.deleted=0 AND n.archived=0 GROUP BY b.id ORDER BY b.created_at').all();
  const counts = db.prepare(`SELECT
      COUNT(CASE WHEN n.deleted=0 AND n.archived=0 THEN 1 END) AS all_notes,
      COUNT(CASE WHEN n.deleted=0 AND n.archived=0 AND n.favorite=1 THEN 1 END) AS favorites,
      COUNT(CASE WHEN n.deleted=0 AND n.archived=1 THEN 1 END) AS archived,
      COUNT(CASE WHEN n.deleted=1 THEN 1 END) AS trash,
      COUNT(CASE WHEN n.deleted=0 AND n.archived=0 AND n.kind='checklist' THEN 1 END) AS tasks,
      COUNT(CASE WHEN n.deleted=0 AND n.archived=0 AND
        EXISTS(SELECT 1 FROM attachments a WHERE a.note_id=n.id) THEN 1 END) AS attachments
    FROM notes n`).get();
  const tags = db.prepare(`SELECT DISTINCT t.value AS tag
    FROM notes n, json_each(n.tags) t
    WHERE n.deleted=0 AND n.archived=0 AND t.type='text' AND trim(t.value)<>''`).all()
    .map(row => row.tag).sort((a,b) => a.localeCompare(b, 'pt-BR'));
  const pending = db.prepare('SELECT COUNT(*) AS n FROM messages m WHERE NOT EXISTS(SELECT 1 FROM note_messages nm WHERE nm.message_id=m.id) AND NOT EXISTS(SELECT 1 FROM dismissed_messages d WHERE d.message_id=m.id)').get().n;
  const rules = db.prepare('SELECT r.*,c.name FROM rules r JOIN chats c ON c.id=r.chat_id').all();
  const chats = db.prepare(`SELECT c.id,c.name FROM chats c
    WHERE c.is_group=1 AND EXISTS(SELECT 1 FROM messages m WHERE m.chat_id=c.id)
    ORDER BY c.name COLLATE NOCASE,c.id`).all();
  res.json({ notebooks,counts,tags,pending,rules,chats,whatsapp:wa.status(), desktop: !!process.env.ELO_DESKTOP });
});
app.post('/api/notebooks', (req,res) => {
  if (!string(req.body.name,60) || !req.body.name.trim()) throw fail('Dê um nome ao caderno (até 60 caracteres).');
  const id = randomUUID();
  if(!validParent(db.prepare(parents).all(),id,req.body.parent_id))throw fail('Pasta inválida.')
  transaction(db,()=>{
  db.prepare('INSERT INTO notebooks VALUES(?,?,?,?)').run(id,req.body.name.trim(),['purple','blue','green','slate'].includes(req.body.color) ? req.body.color : 'purple',Date.now());
  if(req.body.parent_id)db.prepare('INSERT INTO folders VALUES(?,?)').run(id,req.body.parent_id)
  })
  notify();res.json({ id });
});
app.patch('/api/notebooks/:id', (req,res) => {
  if (!string(req.body.name,60) || !req.body.name.trim()) throw fail('Informe um nome válido.');
  transaction(db,()=>{
    if('parent_id' in req.body){
      const {parent_id}=req.body
      if(!validParent(db.prepare(parents).all(),req.params.id,parent_id))throw fail('Escolha outro caderno pai.')
      db.prepare('DELETE FROM folders WHERE book_id=?').run(req.params.id)
      if(parent_id)db.prepare('INSERT INTO folders VALUES(?,?)').run(req.params.id,parent_id)
    }
    db.prepare('UPDATE notebooks SET name=? WHERE id=?').run(req.body.name.trim(),req.params.id)
  }); notify();res.json({ok:true});
});
app.get('/api/notes', (req,res) => {
  const clauses = [], params = [];
  const view = req.query.view || 'all';
  clauses.push(view === 'trash' ? 'n.deleted=1' : 'n.deleted=0');
  if (view !== 'trash') clauses.push(view === 'archived' ? 'n.archived=1' : 'n.archived=0');
  if (view === 'favorites') clauses.push('n.favorite=1');
  if(view==='pinned')clauses.push('EXISTS(SELECT 1 FROM pins WHERE note_id=n.id)');
  if (view === 'tasks') clauses.push("n.kind='checklist'");
  if (view === 'attachments') clauses.push('EXISTS(SELECT 1 FROM attachments a WHERE a.note_id=n.id)');
  if (['text','checklist','chat'].includes(req.query.kind)) {
    clauses.push('n.kind=?');
    params.push(req.query.kind);
  }
  if (req.query.notebook) { clauses.push('n.notebook_id=?'); params.push(req.query.notebook); }
  if (req.query.tag) { clauses.push('EXISTS(SELECT 1 FROM json_each(n.tags) WHERE value=?)'); params.push(req.query.tag); }
  const query = searchQuery(req.query.q || '');
  if (query) {
    clauses.push(`(n.rowid IN (SELECT rowid FROM notes_fts WHERE notes_fts MATCH ?) OR n.id IN (SELECT nm.note_id FROM note_messages nm JOIN messages_fts mf ON mf.rowid=(SELECT rowid FROM messages WHERE id=nm.message_id) WHERE messages_fts MATCH ?))`);
    params.push(query, query);
  }
  const offset = Math.max(0, Math.min(100000000,Math.floor(Number(req.query.offset) || 0)));
  const order = view==='recent'?'n.updated_at DESC':req.query.sort==='manual'?manualOrder:req.query.sort === 'title' ? 'n.title COLLATE NOCASE' : 'n.updated_at DESC';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM notes n WHERE ${clauses.join(' AND ')}`).get(...params).n;
  const notes = db.prepare(`SELECT n.*,${previewColumns},EXISTS(SELECT 1 FROM pins WHERE note_id=n.id) AS pinned,(SELECT COUNT(*) FROM note_messages nm WHERE nm.note_id=n.id) AS message_count,(SELECT COUNT(*) FROM attachments a WHERE a.note_id=n.id) AS attachment_count,(SELECT MIN(r.due_at) FROM reminders r WHERE r.note_id=n.id AND r.deleted=0 AND r.completed=0) AS reminder_due FROM notes n WHERE ${clauses.join(' AND ')} ORDER BY ${view==='recent'?'':'pinned DESC,'}${order},n.id LIMIT 60 OFFSET ?`).all(...params,offset).map(mapNote);
  res.json({notes,total});
});
app.post('/api/notes', (req,res) => {
  const b = req.body;
  if (!notebookExists(b.notebook_id)) throw fail('Escolha um caderno.');
  if (b.kind && !['text','checklist','chat'].includes(b.kind)) throw fail('Tipo de nota inválido.');
  if (!string(b.content || '',1000000) || !string(b.title || '',200) || (b.tags && (!Array.isArray(b.tags) || b.tags.length>20 || b.tags.some(t=>!string(t,40))))) throw fail('Conteúdo inválido.');
  validateChecklist(b.kind,b.content);
  const note = createNote(db,b); notify();res.status(201).json(note);
});
app.get('/api/notes/:id', (req,res) => {
  const note = getNote(req.params.id);
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const beforeId = req.query.before_id || req.query.beforeId || '';
  const messages = db.prepare('SELECT m.* FROM messages m JOIN note_messages nm ON nm.message_id=m.id WHERE nm.note_id=? AND (m.sent_at<? OR (m.sent_at=? AND m.id<?)) ORDER BY m.sent_at DESC,m.id DESC LIMIT 100').all(note.id,before,before,beforeId).reverse();
  const total = db.prepare('SELECT COUNT(*) AS n FROM note_messages WHERE note_id=?').get(note.id).n;
  const attachments = db.prepare('SELECT * FROM attachments WHERE note_id=? ORDER BY created_at').all(note.id);
  res.json({...note,messages,total_messages:total,attachments});
});
app.patch('/api/notes/:id', (req,res) => {
  const original = getNote(req.params.id);const b = req.body;const fields = [],values=[];
  validateChecklist(b.kind || original.kind, b.content ?? original.content);
  for (const key of ['title','content','notebook_id','color','kind','tags','favorite','archived','deleted']) {
    if (!(key in b)) continue;
    let value=b[key];
    if (['favorite','archived','deleted'].includes(key)) value=value?1:0;
    else if (key==='tags') { if (!Array.isArray(value)||value.length>20||value.some(t=>!string(t,40))) throw fail('Etiquetas inválidas.');value=JSON.stringify(value); }
    else if (!string(value,key==='content'?1000000:key==='title'?200:100)) throw fail('Conteúdo inválido.');
    if (key==='notebook_id'&&!notebookExists(value)) throw fail('Caderno não encontrado.');
    if (key==='kind'&&!['text','checklist','chat'].includes(value)) throw fail('Tipo inválido.');
    fields.push(`${key}=?`);values.push(value);
  }
  transaction(db,()=>{
  for(const [sql,args] of edits(original,b,randomUUID))db.prepare(sql).run(...args)
  if (fields.length) db.prepare(`UPDATE notes SET ${fields.join(',')},updated_at=? WHERE id=?`).run(...values,Date.now(),req.params.id);
  });
  notify();res.json(getNote(req.params.id));
});
app.get('/api/messages', (req,res) => {
  const conditions=[],params=[];
  if (req.query.chat) { conditions.push('m.chat_id=?'); params.push(req.query.chat); }
  if (req.query.pending!=='false') conditions.push('NOT EXISTS(SELECT 1 FROM note_messages nm WHERE nm.message_id=m.id) AND NOT EXISTS(SELECT 1 FROM dismissed_messages d WHERE d.message_id=m.id)');
  if (req.query.before) { const before=Number(req.query.before); if(!Number.isFinite(before))throw fail('Cursor inválido.'); conditions.push('(m.sent_at<? OR (m.sent_at=? AND m.id<?))'); params.push(before,before,req.query.before_id || req.query.beforeId || ''); }
  const q=searchQuery(req.query.q||'');
  if(q){conditions.push('m.rowid IN (SELECT rowid FROM messages_fts WHERE messages_fts MATCH ?)');params.push(q);}
  const where=conditions.length?'WHERE '+conditions.join(' AND '):'';
  const total=db.prepare(`SELECT COUNT(*) AS n FROM messages m ${where}`).get(...params).n;
  const messages=db.prepare(`SELECT m.*,c.name AS chat_name,EXISTS(SELECT 1 FROM note_messages nm WHERE nm.message_id=m.id) AS saved FROM messages m JOIN chats c ON c.id=m.chat_id ${where} ORDER BY m.sent_at DESC,m.id DESC LIMIT 50`).all(...params);
  res.json({messages,total});
});
app.post('/api/messages/save', (req,res) => {
  const {ids,notebook_id,note_id,title}=req.body;
  if(!Array.isArray(ids)||!ids.length||ids.length>500||ids.some(id=>!string(id,500)))throw fail('Selecione de 1 a 500 mensagens.');
  if(!notebookExists(notebook_id))throw fail('Escolha um caderno.');
  if(title !== undefined && !string(title,200))throw fail('Título inválido.');
  if(note_id !== undefined && !string(note_id,100))throw fail('Nota destino inválida.');
  const messages=ids.map(id=>db.prepare('SELECT * FROM messages WHERE id=?').get(id));
  if(messages.some(m=>!m))throw fail('Uma mensagem não foi encontrada.');
  const note=transaction(db,()=>{
    const n=note_id?getNote(note_id):createNote(db,{notebook_id,title:title||'Mensagens do WhatsApp',kind:'chat',color:'blue',tags:['whatsapp']});
    if(n.deleted)throw fail('Restaure a nota antes de adicionar mensagens.');
    if(n.kind !== 'chat' || n.notebook_id !== notebook_id)throw fail('Escolha uma nota de mensagens no caderno selecionado.');
    const insert=db.prepare('INSERT OR IGNORE INTO note_messages VALUES(?,?)');
    for(const m of messages){insert.run(n.id,m.id);db.prepare('DELETE FROM dismissed_messages WHERE message_id=?').run(m.id);}
    db.prepare('UPDATE notes SET content=?,updated_at=? WHERE id=?').run(messages.at(-1).body,Date.now(),n.id);return n;
  });
  notify();res.json(note);
});
app.post('/api/messages/dismiss', (req,res) => {
  if(!Array.isArray(req.body.ids)||req.body.ids.length>500)throw fail('Seleção inválida.');
  transaction(db,()=>{for(const id of req.body.ids)db.prepare('INSERT OR IGNORE INTO dismissed_messages VALUES(?)').run(id);});notify();res.json({ok:true});
});
app.post('/api/notes/:id/attachments',upload.array('files',10),async(req,res)=>{
  try{
    getNote(req.params.id);
    const allowed=/^(image\/(jpeg|png|webp|gif|avif|heic)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf|text\/plain)$/;
    for(const file of req.files||[]){
      if(!allowed.test(file.mimetype))throw fail('Use imagens, áudios, vídeos, PDF ou texto.');
    }
    for(const file of req.files||[]){
      const id=randomUUID();await pipeline(createReadStream(file.path),createWriteStream(join(dataDir,'media',id)));
      db.prepare('INSERT INTO attachments VALUES(?,?,?,?,?,?)').run(id,req.params.id,file.originalname.slice(0,250),file.mimetype,file.size,Date.now());
    }
    db.prepare('UPDATE notes SET updated_at=? WHERE id=?').run(Date.now(),req.params.id);notify();res.json({ok:true});
  }finally{for(const file of req.files||[])safeUnlink(file.path);}
});
app.get('/api/media/:id',(req,res)=>{
  if(!/^[a-f0-9-]{36}$/.test(req.params.id))throw fail('Arquivo inválido.',404);
  const a=db.prepare('SELECT name,mime FROM attachments WHERE id=?').get(req.params.id)||db.prepare('SELECT media_name AS name,media_mime AS mime FROM messages WHERE media_path=?').get(req.params.id);
  if(!a)throw fail('Arquivo não encontrado.',404);
  res.setHeader('Content-Type',a.mime);res.setHeader('Content-Security-Policy',"default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
  if(req.query.download==='1')res.attachment(a.name);
  res.sendFile(join(dataDir,'media',req.params.id));
});
app.post('/api/shutdown',(req,res)=>{
  if(!process.env.ELO_DESKTOP || !process.env.ELO_SHUTDOWN_TOKEN || req.body?.token!==process.env.ELO_SHUTDOWN_TOKEN)throw fail('Não autorizado.',403);
  res.json({ok:true});setImmediate(shutdown);
});
app.get('/api/whatsapp/status',(req,res)=>res.json(wa.status()));
app.post('/api/whatsapp/connect',(req,res)=>{wa.connect();res.json(wa.status());});
app.post('/api/whatsapp/disconnect',async(req,res)=>{await wa.disconnect();res.json(wa.status());});
app.get('/api/whatsapp/groups',async(req,res)=>res.json({groups:await wa.listGroups()}));
app.put('/api/whatsapp/rules',(req,res)=>{
  const {groups,notebook_id,own_only,include_media}=req.body;
  if(!Array.isArray(groups)||groups.length>200||!notebookExists(notebook_id))throw fail('Selecione os grupos e um caderno.');
  for(const group of groups)if(!group || !string(group.id,200) || !wa.chats.some(c=>c.id===group.id))throw fail('Grupo não autorizado. Atualize a lista de grupos.');
  transaction(db,()=>{
    db.prepare('UPDATE rules SET enabled=0').run();
    for(const group of groups){
      upsertChat(db,{id:group.id,name:wa.chats.find(c=>c.id===group.id).name,is_group:true});
      db.prepare('INSERT INTO rules VALUES(?,?,?,?,1) ON CONFLICT(chat_id) DO UPDATE SET notebook_id=excluded.notebook_id,own_only=excluded.own_only,include_media=excluded.include_media,enabled=1').run(group.id,notebook_id,own_only?1:0,include_media?1:0);
    }
  });notify();res.json({ok:true});
});
app.post('/api/whatsapp/import',async(req,res)=>{
  if(!Array.isArray(req.body.ids)||req.body.ids.length>200)throw fail('Seleção inválida.');
  res.json(await wa.importHistory(req.body.ids));
});
app.patch('/api/whatsapp/rules/:id',(req,res)=>{db.prepare('UPDATE rules SET enabled=? WHERE chat_id=?').run(req.body.enabled?1:0,req.params.id);notify();res.json({ok:true});});
app.post('/api/import/text',async(req,res)=>{
  const {text,name,notebook_id,dateOrder}=req.body;
  if(!string(text,20000000)||!string(name,100)||!name.trim()||!notebookExists(notebook_id))throw fail('Arquivo ou caderno inválido.');
  const chatId='import-'+name.trim();
  const messages=parseWhatsAppText(text,{chatId,dateOrder:dateOrder==='mdy'?'mdy':'dmy'});
  if(!messages.length)throw fail('Nenhuma mensagem reconhecida. Exporte a conversa do WhatsApp em .txt, com data, horário e remetente.');
  upsertChat(db,{id:chatId,name:name.trim(),is_group:true});
  let added=0;
  // Commit small batches so reading notes and saving edits remain responsive during large imports.
  for(let offset=0;offset<messages.length;offset+=100){
    added+=saveMessages(db,messages.slice(offset,offset+100));
    if(offset && offset%1000===0)notify();
    await new Promise(resolve=>setImmediate(resolve));
  }
  notify();res.json({added,total:messages.length});
});
app.get('/api/storage',(req,res)=>{
  const size=db.prepare('PRAGMA page_count').get().page_count*db.prepare('PRAGMA page_size').get().page_size;
  res.json({bytes:size,messages:db.prepare('SELECT COUNT(*) AS n FROM messages').get().n,notes:db.prepare('SELECT COUNT(*) AS n FROM notes').get().n,integrity:db.prepare('PRAGMA quick_check').get().quick_check,location:dataDir});
});
// Exportação manual .elo (ZIP). A sincronização JSON está em portable.js.
app.get('/api/backup',async(req,res,next)=>{
  const snapshot=join(dataDir,'temp',randomUUID()+'.sqlite');
  try{
    db.exec(`VACUUM INTO '${snapshot.replaceAll("'","''")}'`);
    const clean=new DatabaseSync(snapshot);
    try{clean.exec('PRAGMA secure_delete=ON;DELETE FROM local_drafts;DELETE FROM local_positions;DELETE FROM local_layout;DELETE FROM norven_device;')}finally{clean.close()}
    const archive=archiver('zip',{zlib:{level:3}});
    res.attachment(`Norven-backup-${new Date().toISOString().slice(0,10)}.elo`);
    archive.on('error',error=>{if(!res.headersSent)next(error);else res.destroy(error);});
    archive.pipe(res);archive.file(snapshot,{name:'elo.sqlite'});archive.directory(join(dataDir,'media'),'media');
    res.on('close',()=>safeUnlink(snapshot));await archive.finalize();
  }catch(error){safeUnlink(snapshot);next(error);}
});
const restoreUpload=multer({dest:join(dataDir,'temp'),limits:{fileSize:3*1024**3,files:1}});
app.post('/api/backup/restore',restoreUpload.single('file'),async(req,res)=>{
  const created=[];let source;let committed=false;
  try{
    if(!req.file)throw fail('Escolha um backup .elo.');
    const archive=await unzipper.Open.file(req.file.path).catch(()=>{throw fail('Não foi possível abrir o backup. Selecione um arquivo .elo válido do computador.');});
    const entry=archive.files.find(f=>f.path==='elo.sqlite');
    if(!entry||entry.uncompressedSize>500*1024*1024)throw fail('Backup inválido ou muito grande.');
    const snapshot=join(dataDir,'temp',randomUUID()+'.sqlite');created.push(snapshot);
    await pipeline(entry.stream(),createWriteStream(snapshot));
    source=new DatabaseSync(snapshot,{readOnly:true});source.exec('PRAGMA trusted_schema=OFF');
    if(source.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw fail('O banco do backup está danificado.');
    const version=source.prepare('PRAGMA user_version').get().user_version;
    if(version!==1)throw fail('Versão de backup não suportada.');
    const mediaEntries=archive.files.filter(f=>/^media\/[a-f0-9-]{36}$/.test(f.path)&&f.type==='File');
    let mediaSize=0;
    for(const file of mediaEntries){mediaSize+=file.uncompressedSize;if(mediaSize>2*1024**3)throw fail('O backup excede 2 GB de anexos.');}
    let added=0;
    for(const file of mediaEntries){
      const dest=join(dataDir,'media',basename(file.path));
      if(!existsSync(dest)){
        created.push(dest);
        await pipeline(file.stream(),createWriteStream(dest));
        added++;
      }
    }
    const tables=portableColumns(profileColumns,reminderColumns);
    transaction(db,()=>{for(const [table,cols]of Object.entries(tables)){
      if(extraColumns[table]&&!source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table))continue;
      if(table==='user_profile'&&!source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='user_profile'").get())continue;
      if(table==='reminders'&&!source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='reminders'").get())continue;
      const insert=db.prepare(`INSERT OR IGNORE INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`);
      for(const row of source.prepare(`SELECT ${cols.join(',')} FROM ${table}`).iterate()){
        if(table==='user_profile')validateProfile(row);
        if(table==='reminders')validateReminder(mapReminder(row));
        if(table==='notes'){const tags=JSON.parse(row.tags);if(!Array.isArray(tags)||tags.some(t=>typeof t!=='string'))throw fail('Backup contém etiquetas inválidas.');}
        if(table==='attachments'&&(!uuid(row.id)||!string(row.mime,100)||!string(row.name,250)))throw fail('Anexo inválido no backup.');
        if(table==='notes')validateChecklist(row.kind,row.content);
        if(table==='messages'&&row.media_path&&!/^[a-f0-9-]{36}$/.test(row.media_path))throw fail('Anexo inválido no backup.');
        added+=insert.run(...cols.map(c=>row[c])).changes;
      }
    }});
    committed=true;source.close();source=null;safeUnlink(snapshot);notify();res.json({ok:true,added});
  }catch(error){
    if(error.status)throw error;
    if(error.code==='ENOSPC')throw fail('Espaço insuficiente. Libere espaço e tente novamente.');
    throw fail('Não foi possível restaurar este backup. Confira se o arquivo está completo e é compatível.');
  }
  finally{try{source?.close();}catch{}if(!committed)for(const p of created)safeUnlink(p);if(req.file)safeUnlink(req.file.path);}
});
const escapeHtml=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function noteMarkdown(note){
  const messages=db.prepare('SELECT m.* FROM messages m JOIN note_messages nm ON nm.message_id=m.id WHERE nm.note_id=? ORDER BY m.sent_at,m.id').all(note.id);
  let body=note.kind==='checklist'?JSON.parse(note.content||'[]').map(i=>`- [${i.done?'x':' '}] ${i.text}`).join('\n'):note.kind==='chat'?'':note.content;
  for(const m of messages)body+=`\n\n**${m.sender}** · ${new Date(m.sent_at).toLocaleString('pt-BR')}\n\n${m.body}${m.media_name?'\n[Anexo: '+m.media_name+']':''}`;
  return `# ${note.title}\n\n${body}\n\n${note.tags.map(t=>'#'+t).join(' ')}`;
}
app.get('/api/notes/:id/export',(req,res)=>{const n=getNote(req.params.id);res.attachment(n.title.replace(/[\\/:*?"<>|]/g,'-')+'.md');res.type('text/markdown').send(noteMarkdown(n));});
app.get('/print/:id',(req,res)=>{
  const n=getNote(req.params.id);const notebook=db.prepare('SELECT name FROM notebooks WHERE id=?').get(n.notebook_id);
  const media=[...db.prepare('SELECT id,name,mime FROM attachments WHERE note_id=?').all(n.id),...db.prepare('SELECT m.media_path AS id,m.media_name AS name,m.media_mime AS mime FROM messages m JOIN note_messages nm ON nm.message_id=m.id WHERE nm.note_id=? AND m.media_path IS NOT NULL').all(n.id)];
  const pictures=media.map(a=>{if(a.mime?.startsWith('image/')&&existsSync(join(dataDir,'media',a.id)))return `<figure><img src="data:${escapeHtml(a.mime)};base64,${readFileSync(join(dataDir,'media',a.id)).toString('base64')}"><figcaption>${escapeHtml(a.name)}</figcaption></figure>`;return `<p class="attachment">Anexo: ${escapeHtml(a.name)} (${escapeHtml(a.mime)})</p>`;}).join('');
  res.type('html').send(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${escapeHtml(n.title)}</title><style>body{font:14px/1.8 'Segoe UI',sans-serif;color:#293044;padding:30px 36px}header{color:#7560d5;font-size:15px;border-bottom:1px solid #ddd;padding-bottom:12px}h1{font-size:30px;line-height:1.3}.meta{color:#777;font-size:12px}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}figure{break-inside:avoid;margin:24px 0}img{max-width:100%;max-height:600px;object-fit:contain}figcaption,.attachment{font-size:12px;color:#687086}@page{margin:15mm}</style><header>Nórven / ${escapeHtml(notebook?.name)}</header><h1>${escapeHtml(n.title)}</h1><p class="meta">Atualizada em ${new Date(n.updated_at).toLocaleString('pt-BR')}</p><pre>${escapeHtml(noteMarkdown(n).split('\n').slice(2).join('\n'))}</pre>${pictures}</html>`);
});
return {router:app,scope,binding,async close(){
  for(const client of clients)client.end();
  await syncListener.close(); syncManager.close();
  await Promise.race([wa.shutdown(),new Promise(resolve=>setTimeout(resolve,4000).unref())]);
  db.close();
}}
}
const app=express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  if (!['127.0.0.1','localhost','[::1]'].includes(req.hostname)) return res.status(403).json({ error: 'Acesso somente neste computador.' });
  if (req.headers.origin && ![`http://127.0.0.1:${server?.address()?.port}`,`http://localhost:${server?.address()?.port}`].includes(req.headers.origin)) return res.status(403).json({ error: 'Origem não autorizada.' });
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  if(req.path.startsWith('/api/')||req.path.startsWith('/print/'))res.setHeader('Cache-Control','no-store');
  next();
});
app.use('/api/backup/merge',express.json({limit:'48mb'}));
app.use(express.json({ limit: '25mb' }));
let active=await openSpace(''),switching=false;
app.post('/api/select-space',async(req,res)=>{
  const {scope,token}=req.body||{};
  if(!process.env.ELO_SHUTDOWN_TOKEN||token!==process.env.ELO_SHUTDOWN_TOKEN)return res.sendStatus(403);
  if(typeof scope!=='string'||(scope!==''&&!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(scope)))return res.sendStatus(400);
  if(switching||stopping)return res.sendStatus(409);
  if(scope===active.scope)return res.json(active.binding());
  if(process.env.ELO_SYNC_HOST)return res.status(409).json({error:'Encerre o serviço vinculado antes de trocar a conta.'});
  switching=true;
  try{
    const next=await openSpace(scope);
    const data=next.binding();
    if(scope && data.owner && data.owner!==scope){await next.close();return res.sendStatus(409)}
    const previous=active;
    active=next;
    await previous.close();
    res.json(data);
  }finally{switching=false}
});
app.use((req,res,next)=>{
  if(switching)return res.sendStatus(503);
  if(req.path==='/api/reminders/due'){
    const state=active.binding();
    if(state.signedOut)return res.json({reminders:[]});
  }
  active.router(req,res,next);
});
if(process.argv.includes('--production')){
  app.use((req,res,next)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://*.supabase.co; font-src 'self'; object-src 'none'; frame-ancestors 'none'");next();});
  app.use(express.static(join(root,'dist')));app.get('/{*path}',(req,res)=>res.sendFile(join(root,'dist','index.html')));
}else{
  const {createServer}=await import('vite');const vite=await createServer({root,server:{middlewareMode:true},appType:'spa'});app.use(vite.middlewares);
}
app.use((error,req,res,next)=>{
  if(res.headersSent)return next(error);
  for(const file of [...(req.files||[]),req.file])if(file)try{unlinkSync(file.path)}catch{}
  console.error(error.message);
  res.status(error.status|| (error.code==='LIMIT_FILE_SIZE'?413:500)).json({error:error.code==='LIMIT_FILE_SIZE'?(req.path==='/api/backup/restore'?'O arquivo de backup excede 3 GB.':'Arquivo maior que 300 MB.'):error.message||'Não foi possível concluir. Tente novamente.'});
});
server=app.listen(Number(process.env.PORT ?? 3000),'127.0.0.1',error=>{
  if(error){console.error('Não foi possível iniciar o serviço local: '+error.message);process.exit(1);return;}
  console.log('ELO_READY:'+server.address().port);
});
let stopping=false;
async function shutdown(){
  if(stopping)return;stopping=true;
  server.close();try{await active.close();}finally{process.exit(0);}
}
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
