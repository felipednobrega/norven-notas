import test from 'node:test'
import assert from 'node:assert/strict'
import {baseline} from '../src/cloud/shared.js'
import {createSyncEngine} from '../src/cloud/syncEngine.js'

// Dois clientes independentes, com uma única revisão condicional no servidor.
// O teste do adaptador móvel cobre o SQL real. Aqui controlamos a ordem de rede.
function library(){
  const note={id:'n',title:'Título',kind:'text',content:'Inicial',tags:'[]',
    favorite:0,deleted:0,archived:0,color:'blue',notebook_id:'a',updated_at:10}
  return {format:'elo-mobile',version:1,owner:'A',media:[],tables:{
    notebooks:[{id:'a',name:'Notas',color:'blue'}],notes:[note],pins:[],folders:[],
    user_profile:[],messages:[],attachments:[],revisions:[]
  }}
}

function server(){
  return {
    copy:library(),revision:'initial',uploads:0,downloads:0,
    async head(){return {revision:this.revision,saved_at:1}},
    async download(){this.downloads++;return new Blob([JSON.stringify(this.copy)])},
    async save(blob,previous,id){
      if(previous!==this.revision)throw Error('conflict')
      this.copy=JSON.parse(await blob.text())
      this.revision=id
      this.uploads++
      return this.head()
    }
  }
}

async function device(store){
  const local=structuredClone(store.copy)
  const state={owner:'A',base:await baseline(local.tables),revision:store.revision,dirty:false}
  const d={state,local,session:'A',generation:0}
  d.sync=createSyncEngine({
    owner:'A',store,read:()=>state,persist:async patch=>Object.assign(state,patch),
    auth:{getSession:async()=>({data:{session:{user:{id:d.session}}}})},
    metadata:async()=>({tables:structuredClone(local.tables),generation:d.generation}),
    snapshot:async()=>structuredClone(local),onMerge:()=>{},
    api:async(path,options)=>{
      assert.equal(path,'/backup/merge')
      const {owner,tables,expectedGeneration}=JSON.parse(options.body)
      assert.equal(owner,state.owner)
      if(expectedGeneration!==d.generation)throw Error('retry')
      const notes=new Map([...local.tables.notes,...tables.notes].map(n=>[n.id,n]))
      local.tables={...tables,notes:[...notes.values()]}
    }
  })
  return d
}

test('Atualizar restaura nota ausente mesmo com a mesma revisão e sem enviar cópia vazia',async()=>{
  const store=server(),phone=await device(store)
  phone.local.tables.notes=[]
  const result=await phone.sync({force:true})
  assert.equal(result.received,true)
  assert.equal(result.counts.active,1)
  assert.equal(phone.local.tables.notes[0].content,'Inicial')
  assert.equal(store.uploads,0)
})

test('mudança sem aviso da interface sobrevive à reabertura e chega ao segundo aparelho',async()=>{
  const store=server(),phone=await device(store),pc=await device(store)
  phone.local.tables.notes[0].content='Offline'
  assert.equal((await phone.sync()).sent,true)
  await pc.sync()
  assert.equal(pc.local.tables.notes[0].content,'Offline')
  assert.equal(store.uploads,1)
})

test('celular com relógio atrasado edita texto e notebook marca favorito offline',async()=>{
  const store=server(),phone=await device(store),pc=await device(store)
  Object.assign(phone.local.tables.notes[0],{content:'Celular',updated_at:9})
  Object.assign(pc.local.tables.notes[0],{favorite:1,updated_at:30})
  phone.state.dirty=pc.state.dirty=true
  await pc.sync()
  pc.state.dirty=false
  await phone.sync()
  await pc.sync()
  const n=pc.local.tables.notes[0]
  assert.equal(n.content,'Celular')
  assert.equal(n.favorite,1)
  assert.deepEqual(n,phone.local.tables.notes[0])
})

test('não enviar nem baixar dados após troca de identidade',async()=>{
  const store=server(),pc=await device(store)
  pc.session='B'
  await assert.rejects(pc.sync({force:true}),/reauth/)
  assert.equal(store.downloads+store.uploads,0)
})

test('mídia ausente impede substituir a última cópia confirmada',async()=>{
  const store=server(),pc=await device(store)
  pc.local.tables.attachments.push({id:'ausente'})
  pc.state.dirty=true
  await assert.rejects(pc.sync(),/incomplete/)
  assert.equal(store.uploads,0)
  assert.equal(pc.state.dirty,true)
})

test('falha no download durante a auditoria não resulta em falso sucesso no próximo ciclo',async()=>{
  const store=server(),pc=await device(store)
  pc.local.tables.notes=[]
  const download=store.download
  store.download=async()=>{throw Error('network')}
  await assert.rejects(pc.sync(),/network/)
  store.download=download
  assert.equal((await pc.sync()).received,true)
  assert.equal(pc.local.tables.notes.length,1)
})

test('envio concorrente entre consulta e gravação é conciliado antes de tentar outra vez',async()=>{
  const store=server(),pc=await device(store),phone=await device(store)
  pc.local.tables.notes[0].title='Computador'
  phone.local.tables.notes[0].content='Telefone'
  pc.state.dirty=phone.state.dirty=true
  const save=store.save
  store.save=async function(...args){
    store.save=save
    await phone.sync()
    return save.call(this,...args)
  }
  await assert.rejects(pc.sync({force:true}),/retry/)
  assert.equal(pc.state.dirty,true)
  await pc.sync({force:true})
  assert.equal(store.copy.tables.notes[0].title,'Computador')
  assert.equal(store.copy.tables.notes[0].content,'Telefone')
})

test('a contagem não mistura itens ativos, arquivados e excluídos',async()=>{
  const store=server(),pc=await device(store)
  const [n]=pc.local.tables.notes
  pc.local.tables.notes.push({...n,id:'b',archived:1},{...n,id:'c',archived:1,deleted:1})
  const result=await pc.sync({force:true})
  assert.deepEqual(result.counts,{active:1,archived:1,trash:1})
  assert.equal(result.sent,true)
  assert.equal(result.received,false)
})
