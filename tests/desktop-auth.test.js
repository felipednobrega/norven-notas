import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import {createClient} from '@supabase/supabase-js'

test('Windows aceita as chaves de recuperação do SDK e preserva a sessão',async t=>{
  const root=await mkdtemp(join(tmpdir(),'norven-auth-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const source=new URL('../desktop/main.cjs',import.meta.url)
  const require=createRequire(source)
  const handlers=new Map()
  const noop=()=>{}
  const electron={
    app:{getPath:()=>root,setName:noop,setPath:noop,requestSingleInstanceLock:()=>true,on:noop,whenReady:()=>({then:noop})},
    safeStorage:{encryptString:value=>Buffer.from(value),decryptString:value=>value.toString()},
    ipcMain:{handle:(name,fn)=>handlers.set(name,fn),on:noop}
  }
  const sender={}
  const originUrl='http://127.0.0.1:4500'
  const configure=runInNewContext(await readFile(source,'utf8')+'\nmainWindow={webContents:sender};origin=originUrl;configureUserAgent;',{
    sender,originUrl,process:{argv:[]},__dirname:root,
    require:name=>name==='electron'?electron:require(name)
  })
  for(const name of ['Nórven','No\u0301rven','Norven']){
    let actual
    configure({getUserAgent:()=>`Mozilla/5.0 (Windows NT 10.0) ${name}/1.6.4 Electron/45.8.1`,setUserAgent:value=>{actual=value}})
    assert.equal(actual,'Mozilla/5.0 (Windows NT 10.0) Norven/1.6.4 Electron/45.8.1')
  }
  const call=(action,key,value)=>handlers.get('account-storage')({sender,senderFrame:{url:originUrl+'/'}},action,value,key)
  const storage={getItem:k=>call('read',k),setItem:(k,v)=>call('write',k,v),removeItem:k=>call('remove',k)}
  const client=createClient('https://example.supabase.co','test',{
    auth:{storageKey:'norven-session',storage,flowType:'pkce',autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async()=>Response.json({})}
  })
  await client.auth.getSession()
  await storage.setItem('norven-session','existing')
  const {error}=await client.auth.resetPasswordForEmail('test@example.org',{redirectTo:'com.elo.notas://auth/callback'})
  assert.ifError(error)
  assert.equal(await storage.getItem('norven-session'),'existing')
  assert.match(await storage.getItem('norven-session-code-verifier'),/\/recovery/)
  await assert.rejects(storage.getItem('norven-session-flow-../../bad-code-verifier'),/Chave inválida/)
})
