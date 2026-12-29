import {readFileSync,statSync,writeFileSync,unlinkSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {isSample,transaction} from './database.js'
import {extraColumns,syncInsert,keepVersion} from './organize.js'
import {profileColumns,validateProfile} from '../src/profile/model.js'
import {reminderColumns,validateReminder,mapReminder} from '../src/reminders/model.js'

const columns={
  notebooks:['id','name','color','created_at'],chats:['id','name','is_group','updated_at'],
  notes:['id','notebook_id','title','content','kind','color','tags','favorite','archived','deleted','source_chat_id','created_at','updated_at'],
  messages:['id','chat_id','sender','body','type','from_me','sent_at','media_path','media_name','media_mime','created_at'],
  attachments:['id','note_id','name','mime','size','created_at'],note_messages:['note_id','message_id'],
  dismissed_messages:['message_id'],user_profile:profileColumns,reminders:reminderColumns,...extraColumns
}
function mediaIds(t){
  const ids=new Set([...t.attachments.map(a=>a.id),...t.messages.map(m=>m.media_path).filter(Boolean)])
  for(const id of ids)if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id))throw Error('media')
  return ids
}

export function snapshot(db,dir,metadata=false){
  const tables={}
  for(const [table,cols] of Object.entries(columns))tables[table]=db.prepare('SELECT '+cols.join(',')+' FROM '+table).all()
  const linked=new Set(['pins','revisions','reminders','note_messages','attachments'].flatMap(k=>tables[k].map(x=>x.note_id)))
  tables.notes=tables.notes.filter(n=>linked.has(n.id)||!isSample(n))
  if(metadata)return {tables}
  const media=[]
  let total=0
  for(const id of mediaIds(tables)){
    const path=join(dir,id)
    if(!existsSync(path))continue
    const size=statSync(path).size
    total+=size
    if(size>21*1024**2||total>34*1024**2)throw Error('size')
    media.push({id,base64:readFileSync(path,'base64')})
  }
  return {format:'elo-mobile',version:1,created_at:Date.now(),tables,media}
}

export function mergeSnapshot(db,dir,data){
  if(data?.format!=='elo-mobile'||data.version!==1||!Array.isArray(data.media))throw Error('format')
  const t=data.tables
  for(const name of ['reminders','user_profile',...Object.keys(extraColumns)])t[name]??=[]
  let count=0
  for(const k of Object.keys(columns))if(!Array.isArray(t[k])||(count+=t[k].length)>200000)throw Error('rows')
  const ids=mediaIds(t),created=[]
  try{
    for(const {id,base64} of data.media){
      if(!ids.delete(id)||typeof base64!=='string'||base64.length>28*1024**2||!/^[a-zA-Z0-9+/]*={0,2}$/.test(base64))throw Error('media')
      const file=join(dir,id)
      if(existsSync(file))continue
      writeFileSync(file,base64,{encoding:'base64',flag:'wx'})
      created.push(file)
    }
    transaction(db,()=>{
      db.exec('DELETE FROM pins;DELETE FROM folders')
      const find=db.prepare('SELECT * FROM notes WHERE id=?')
      for(const [table,cols] of Object.entries(columns)){
        const insert=db.prepare(syncInsert(table,cols))
        for(const row of t[table]){
          if(table==='user_profile')validateProfile(row)
          if(table==='reminders')validateReminder(mapReminder(row))
          if(table==='notes'){
            if(!Array.isArray(JSON.parse(row.tags))||JSON.parse(row.tags).some(v=>typeof v!=='string'))throw Error('tags')
            const prior=keepVersion(find.get(row.id),row)
            if(prior)db.prepare(prior[0]).run(...prior[1])
          }
          insert.run(...cols.map(c=>row[c]))
        }
      }
    })
  }catch(e){
    for(const path of created)try{unlinkSync(path)}catch{}
    throw e
  }
}

export function installPortable(app,db,dir,binding,notify){
  app.get('/api/backup/portable',(req,res)=>res.json(snapshot(db,dir,req.query.metadata==='1')))
  app.post('/api/backup/merge',(req,res)=>{
    if(!req.body?.owner||req.body.owner!==binding().owner)return res.sendStatus(409)
    mergeSnapshot(db,dir,req.body)
    notify()
    res.json({ok:true})
  })
}
