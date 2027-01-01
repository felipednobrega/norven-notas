import test from 'node:test'
import assert from 'node:assert/strict'
import {vault,backupQueue} from '../src/cloud/backup.js'
test('backup pendente sobrevive a erro de rede e pode ser reenviado',async()=>{
 let calls=0
 const states=[]
 const q=backupQueue(async()=>{if(++calls===1)throw Error()},s=>states.push(s))
 q.change();q.change()
 await q.flush()
 await q.flush()
 assert.equal(calls,2)
 assert.equal(states.at(-1),'saved')
 q.stop()
})
test('uma alteração durante o envio gera outra cópia',async()=>{
 let calls=0
 const q=backupQueue(async()=>{if(++calls===1)q.change()},()=>{})
 q.change()
 await q.flush()
 await q.flush()
 q.stop()
 assert.equal(calls,2)
})
test('conflito de revisão mantém a cópia anterior e remove só o envio rejeitado',async()=>{
 let removed,uploaded,filter
 const client={storage:{from:()=>({upload:async p=>{uploaded=p;return{}},remove:async p=>{removed=p}})},from:()=>({
 update(){return this},match(m){filter=m;return this},select(){return this},async maybeSingle(){return {data:null}}
 })}
 const v=vault(client,'ana','mobile')
 await assert.rejects(v.save(new Blob(['abc']),'old'),/conflict/)
 assert.deepEqual(filter,{owner:'ana',kind:'mobile',revision:'old'})
 assert.deepEqual(removed,[uploaded])
 assert.match(uploaded,/^ana\/mobile\//)
 assert.notEqual(uploaded,'ana/mobile/old')
 await assert.rejects(v.save({size:46*1024**2}),/size/)
})

test('sem rede, acumula edições e reenvia após falha transitória sem outra edição',async()=>{
 let online=false, calls=0
 const phases=[]
 const q=backupQueue(async()=>{if(++calls===1)throw Error('network')},s=>phases.push(s),5,()=>online,10)
 try{
   q.change();q.change();await q.flush()
   assert.equal(calls,0)
   online=true
   await q.flush()
   for(let i=0;i<50&&calls<2;i++)await new Promise(resolve=>setTimeout(resolve,10))
   assert.equal(calls,2)
   assert.equal(phases.at(-1),'saved')
 }finally{q.stop()}
})
test('sem autorização ou com conflito não repete o envio em ciclo',async()=>{
 for(const message of ['reauth','conflict','size']){
   let calls=0
   const q=backupQueue(async()=>{calls++;throw Error(message)},()=>{},5,()=>true,5)
   q.change();await q.flush()
   await new Promise(resolve=>setTimeout(resolve,30))
   q.stop()
   assert.equal(calls,1)
 }
})

test('revisão pendente suspende consultas automáticas e libera só na ação manual',async()=>{
 let calls=0
 const q=backupQueue(async({force})=>{
   calls++
   if(calls===1)throw Error('review')
   assert.equal(force,true)
 },()=>{},1)
 try{
   await q.check()
   q.change()
   await q.check()
   await q.flush()
   assert.equal(calls,1)
   await q.check(true)
   assert.equal(calls,2)
 }finally{await q.stop()}
})
