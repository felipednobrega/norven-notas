// Shared by the two SQLite adapters. No schema changes to existing note rows.
export const extraColumns={
  pins:['note_id'],
  folders:['book_id','parent_id'],
  revisions:['id','note_id','title','content','kind','saved_at']
}
export const extras=`
CREATE TABLE IF NOT EXISTS pins(note_id TEXT PRIMARY KEY REFERENCES notes(id));
CREATE TABLE IF NOT EXISTS folders(book_id TEXT PRIMARY KEY REFERENCES notebooks(id),parent_id TEXT NOT NULL REFERENCES notebooks(id),CHECK(book_id<>parent_id));
CREATE TABLE IF NOT EXISTS revisions(id TEXT PRIMARY KEY,note_id TEXT NOT NULL REFERENCES notes(id),title TEXT NOT NULL,content TEXT NOT NULL,kind TEXT NOT NULL,saved_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS revision_time ON revisions(note_id,saved_at DESC);
CREATE TABLE IF NOT EXISTS local_drafts(book_id TEXT PRIMARY KEY,body TEXT NOT NULL);
`
export function validParent(books,id,parent){
  if(!parent)return true
  const links=new Map(books.map(b=>[b.id,b.parent_id]))
  const seen=new Set([id])
  while(parent){
    if(seen.has(parent)||!links.has(parent))return false
    seen.add(parent)
    parent=links.get(parent)
  }
  return true
}
export const parents='SELECT b.id,f.parent_id FROM notebooks b LEFT JOIN folders f ON f.book_id=b.id'
export const history='SELECT id,title,content,kind,saved_at FROM revisions WHERE note_id=? ORDER BY saved_at DESC,rowid DESC LIMIT 10'

// Contrato comum dos dois SQLite. A ordem respeita as chaves estrangeiras.
// Não aceitar nomes de tabelas ou colunas fornecidos por um arquivo externo.
export function portableColumns(profileColumns,reminderColumns,indexed=false){
  const tables={
    notebooks:['id','name','color','created_at'],chats:['id','name','is_group','updated_at'],
    notes:['id','notebook_id','title','content','kind','color','tags','favorite','archived','deleted','source_chat_id','created_at','updated_at'],
    messages:['id','chat_id','sender','body','type','from_me','sent_at','media_path','media_name','media_mime','created_at'],
    attachments:['id','note_id','name','mime','size','created_at'],note_messages:['note_id','message_id'],
    dismissed_messages:['message_id'],user_profile:profileColumns,reminders:reminderColumns,...extraColumns
  }
  // O Windows usa FTS5. No celular a busca normalizada é reconstruída no destino.
  if(indexed)for(const key of ['notes','messages'])tables[key].push('search_text')
  return tables
}

// Only the adapters' fixed column lists may be passed here.
export function syncInsert(table,cols){
  const values=' INTO '+table+'('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')'
  const timed=cols.includes('updated_at')
  if(!timed && table!=='notebooks')return 'INSERT OR IGNORE'+values
  const update=cols.filter(c=>c!=='id'&&c!=='created_at').map(c=>c+'=excluded.'+c).join(',')
  return 'INSERT'+values+' ON CONFLICT(id) DO UPDATE SET '+update+
    (timed?' WHERE excluded.updated_at>='+table+'.updated_at':'')
}

export function keepVersion(before,incoming){
  if(!before||before.title===incoming.title&&before.content===incoming.content&&before.kind===incoming.kind)return
  const old=before.updated_at>incoming.updated_at?incoming:before
  return ['INSERT OR IGNORE INTO revisions VALUES(?,?,?,?,?,?)',
    ['sync-'+old.id+'-'+old.updated_at,old.id,old.title,old.content,old.kind,old.updated_at]]
}
export function edits(note,patch,uuid){
  const ops=[]
  if('pinned' in patch)ops.push([patch.pinned?'INSERT OR IGNORE INTO pins VALUES(?)':'DELETE FROM pins WHERE note_id=?',[note.id]])
  if(['title','content','kind'].some(k=>k in patch&&patch[k]!==note[k])){
    ops.push(['INSERT INTO revisions VALUES(?,?,?,?,?,?)',[uuid(),note.id,note.title,note.content,note.kind,Date.now()]])
    ops.push(['DELETE FROM revisions WHERE note_id=? AND id NOT IN (SELECT id FROM revisions WHERE note_id=? ORDER BY saved_at DESC,rowid DESC LIMIT 10)',[note.id,note.id]])
  }
  return ops
}
