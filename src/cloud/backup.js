import {manifest,prepare,restore} from './parts.js'

// O arquivo de índice só passa a ser visível depois que todos os blocos chegaram.
// A condição sobre a revisão anterior impede substituir um envio concorrente.
export function vault(client, owner, kind) {
  const bucket = client.storage.from('norven-private')
  const path = id => owner + '/' + kind + '/' + id
  const table = () => client.from('norven_backups')
  const match = { owner, kind }
  let cache
  async function read(id){
    const {data,error}=await bucket.download(path(id))
    if(error)throw error
    return data
  }
  async function upload(id,blob){
    const {error}=await bucket.upload(path(id),blob,{contentType:'application/octet-stream'})
    if(error)throw error
  }
  async function cleanup(ids){
    for(let i=0;i<ids.length;i+=100){
      try{await bucket.remove(ids.slice(i,i+100).map(path))}catch{}
    }
  }
  return {
    async head() {
      const { data, error } = await table().select('revision,saved_at').match(match).maybeSingle()
      if (error) throw error
      return data
    },
    async download(id) {
      const blob=await read(id)
      const result=await restore(blob,read)
      cache={id,parts:await manifest(blob)}
      return result
    },
    // IDs de mídia são imutáveis. Referências locais nunca são aceitas de um
    // arquivo importado. Só valem para a revisão confirmada nesta instância.
    hasMedia(revision){return revision===cache?.id&&!!cache?.media?.length},
    mediaPlan(revision,tables){
      if(!revision||cache?.id!==revision||!cache.media?.length)return
      const ids=[...new Set([...(tables.attachments||[]).map(a=>a.id),
        ...(tables.messages||[]).map(m=>m.media_path).filter(Boolean)])]
      if(ids.length!==cache.media.length||ids.some((id,i)=>id!==cache.media[i].id))return
      return {media:ids.map(id=>({id})),known:cache.media}
    },
    async save(blob, previous, revision = crypto.randomUUID(),known) {
      if(known&&(!previous||cache?.id!==previous||known!==cache.media))throw Error('retry')
      if (!blob.size || blob.size > 45 * 1024 ** 2) throw Error('size')
      const fresh=[]
      let parts=[],old=[],media
      if(previous && bucket.download){
        old=(cache?.id===previous ? cache.parts : await manifest(await read(previous)))||[]
      }
      try{
        if((kind==='mobile'&&blob.type==='application/json')||blob.size>512*1024){
          const packed=await prepare(blob,old,kind==='mobile',async(id,data)=>{
            await upload(id,data);fresh.push(id)
          },known)
          media=packed.media
          parts=packed.parts
          blob=packed.result
        }
        await upload(revision,blob)
      }catch(e){
        await cleanup(fresh)
        throw e
      }
      const row = {revision, saved_at:new Date().toISOString()}
      const query = previous
        ? table().update(row).match({...match,revision:previous})
        : table().insert({...match,...row})
      const result = await query.select('revision,saved_at').maybeSingle()
      // A lost response may mean the commit succeeded. Never delete an uncertain upload.
      if (result.error) {
        if(result.error.code==='23505')await cleanup([revision,...fresh])
        throw result.error
      }
      if (!result.data) {
        await cleanup([revision,...fresh])
        throw Error('conflict')
      }
      cache={id:revision,parts,media}
      if(previous){
        const keep=new Set(parts.map(p=>p.id))
        void cleanup([previous,...new Set(old.filter(p=>!keep.has(p.id)).map(p=>p.id))])
      }
      return result.data
    }
  }
}

// dirty aqui significa trabalho da fila. O dirty persistido no banco representa
// conteúdo local ainda não confirmado. Consultas também passam pela fila.
export function backupQueue(save, notify, delay=12000, online=()=>true, retry=5000) {
  let force=false,reviewing=false
  let timer, running, disposed=false, dirty=false, failures=0, wake=false
  function schedule(ms) {
    clearTimeout(timer)
    if (!disposed && online()) timer=setTimeout(flush,ms)
  }
  function change() {
    if (disposed) return
    dirty=true
    notify('pending')
    schedule(delay)
  }
  function flush() {
    if (disposed) return
    if (running) { wake=true; return running }
    if (!dirty || !online() || reviewing) return
    clearTimeout(timer)
    dirty=false
    wake=false
    notify('saving')
    const verify=force
    force=false
    running=Promise.resolve().then(()=>save({force:verify})).then(result=>{
      failures=0
      if (disposed) return
      if (dirty) {force=force||verify;schedule(wake?0:delay)}
      else notify('saved',result)
    }).catch(error=>{
      reviewing=error?.message==='review'&&!force
      force=force||verify
      dirty=true
      if (disposed) return
      notify('failed',error)
      if (!['size','incomplete','conflict','reauth','review'].includes(error?.message) && error?.code!=='23505')
        schedule(wake?0:Math.min(300000,retry*2**Math.min(failures++,7)))
      else if(error?.message==='review'&&!reviewing)schedule(0)
    }).finally(()=>{running=null})
    return running
  }
  // Uma conferência manual deve comparar os dados mesmo com revisões iguais.
  function check(manual=false){
    if(disposed||!online()||running&&!manual)return running
    if(manual)reviewing=false
    force=force||manual
    dirty=true
    return flush()
  }
  return {change,check,flush,stop(){ disposed=true;clearTimeout(timer);return running }}
}
