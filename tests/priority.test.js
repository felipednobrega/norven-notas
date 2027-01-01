import test from 'node:test'
import assert from 'node:assert/strict'
import {seal,unseal} from '../src/locked.js'
import {prepare,restore} from '../src/cloud/parts.js'

test('Senha correta recupera o texto, senha errada e adulteração falham',async()=>{
 const text='Informações confidenciais 🗒', pw='frase de teste 2026'
 const encrypted=await seal(pw,text)
 assert.ok(!encrypted.includes(text))
 assert.equal(await unseal(pw,encrypted),text)
 await assert.rejects(unseal(pw+'!',encrypted))
 await assert.rejects(unseal(pw,encrypted.slice(0,-8)+'aaaaaaaa'))
})
test('backup móvel só transmite blocos alterados e identifica corrupção',async()=>{
 const blobs=new Map()
 let bytes=0
 const upload=async(id,blob)=>{bytes+=blob.size;blobs.set(id,blob)}
 const backup={format:'elo-mobile',version:1,tables:{notebooks:[],notes:[{title:'Início'}],messages:[]},media:[{id:'1',base64:'A'.repeat(500000)}]}
 const blob=()=>new Blob([JSON.stringify(backup)])
 const a=await prepare(blob(),[],true,upload)
 bytes=0
 backup.tables.notes[0].title='Novo título'
 const b=await prepare(blob(),a.parts,true,upload)
 assert.ok(bytes<100)
 assert.deepEqual(JSON.parse(await (await restore(b.result,id=>blobs.get(id))).text()),backup)
 await assert.rejects(restore(b.result,()=>new Blob(['!'])),/integrity/)
 const old=blob()
 assert.equal(await restore(old),old)
})
test('cópia binária reconstrói todos os bytes após edição',async()=>{
 const data=new Uint8Array(2**20).fill(7)
 const store=new Map()
 const save=async(id,b)=>store.set(id,b)
 const a=await prepare(new Blob([data]),[],false,save)
 data[100]=8
 const b=await prepare(new Blob([data]),a.parts,false,save)
 const result=await restore(b.result,id=>store.get(id))
 assert.deepEqual(new Uint8Array(await result.arrayBuffer()),data)
})

test('nuvem móvel mantém anexos, lê versões anteriores e recupera após nova sessão',async()=>{
 const {vault}=await import('../src/cloud/backup.js')
 const files=new Map(),sent=[]
 let head=null
 const bucket={
   async download(path){assert.ok(files.has(path));return {data:files.get(path)}},
   async upload(path,data){assert.ok(!files.has(path));sent.push(data.size);files.set(path,data);return {}},
   async remove(paths){for(const path of paths)files.delete(path);return {}}
 }
 const client={storage:{from:()=>bucket},from:()=>({
   insert(v){this.next=v;return this},
   update(v){this.next=v;return this},
   match(f){this.filter=f;return this},
   select(){return this},
   async maybeSingle(){
     if(this.filter?.revision&&this.filter.revision!==head.revision)return {data:null}
     head=this.next||head
     return {data:head}
   }
 })}
 const session=()=>vault(client,'ana','mobile')
 const payload={format:'elo-mobile',version:1,tables:{notes:[{content:'um'}],attachments:[],revisions:[]},media:[{id:'a',base64:'B'.repeat(1000000)}]}
 const blob=()=>new Blob([JSON.stringify(payload)],{type:'application/json'})
 files.set('ana/mobile/antigo',blob())
 head={revision:'antigo'}
 assert.deepEqual(JSON.parse(await (await session().download('antigo')).text()),payload)
 payload.tables.attachments=[{id:'a'}]
 payload.tables.messages=[{media_path:'b'}]
 payload.media.push({id:'b',base64:'CCCC'})
 const live=session()
 const a=await live.save(blob(),'antigo')
 sent.length=0
 payload.tables.notes[0].content='dois'
 assert.equal(live.mediaPlan('old',payload.tables),undefined)
 assert.equal(live.mediaPlan(a.revision,{attachments:[{id:'other'}]}),undefined)
 const plan=live.mediaPlan(a.revision,payload.tables)
 const small=new Blob([JSON.stringify({...payload,media:plan.media})],{type:'application/json'})
 assert.ok(small.size<1000)
 const b=await live.save(small,a.revision,undefined,plan.known)
 assert.ok(sent.reduce((n,x)=>n+x,0)<5000)
 const restored=await session().download(b.revision)
 assert.deepEqual(JSON.parse(await restored.text()),payload)
 assert.ok(!files.has('ana/mobile/'+a.revision))
})

test('SQLite não regrava uma nota idêntica nem aciona índices sem mudanças',async()=>{
 const {DatabaseSync}=await import('node:sqlite')
 const {syncInsert}=await import('../server/organize.js')
 const db=new DatabaseSync(':memory:')
 try{
  db.exec('CREATE TABLE notes(id TEXT PRIMARY KEY, title TEXT, updated_at INTEGER)')
  const write=db.prepare(syncInsert('notes',['id','title','updated_at']))
  assert.equal(write.run('a',null,8).changes,1)
  assert.equal(write.run('a',null,8).changes,0)
  assert.equal(write.run('a','Alterada',8).changes,1)
  assert.equal(write.run('a','Antiga',7).changes,0)
 }finally{db.close()}
})
