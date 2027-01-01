// Reuse immutable blocks only from the exact revision guarded by the CAS update.
// A failed writer may discard its own new blocks, never another writer's data.
const signature='NORVEN-PARTS-1\n'
const max=45*1024**2
const hash=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
export async function manifest(blob){
  if(await blob.slice(0,signature.length).text()!==signature)return null
  if(blob.size>1024**2)throw Error('manifest')
  const parts=JSON.parse(await blob.slice(signature.length).text())
  if(!Array.isArray(parts)||!parts.length||parts.length>4096||
    parts.some(p=>!/^part-[0-9a-f-]{36}$/.test(p.id)||!/^\w{64}$/.test(p.sha)||!Number.isSafeInteger(p.size)||p.size<1)||
    parts.reduce((n,p)=>n+p.size,0)>max)throw Error('manifest')
  return parts
}
export async function restore(blob,read){
  const parts=await manifest(blob)
  if(!parts)return blob
  const out=[]
  for(const p of parts){
    const block=await read(p.id)
    if(block.size!==p.size||await hash(block)!==p.sha)throw Error('integrity')
    out.push(block)
  }
  return new Blob(out)
}
async function* split(blob,mobile,remember,known){
  if(mobile){
    // Separate stable groups of rows from media and volatile timestamps.
    const {tables,media,...meta}=JSON.parse(await blob.text())
    // Each chunk includes its own punctuation so concatenation restores plain .elo-mobile.
    let prefix=JSON.stringify(meta).slice(0,-1)+',"tables":{'
    const names=Object.keys(tables)
    for(const name of [...names,'media']){
      if(name==='media')prefix+='},'
      else if(name!==names[0])prefix+=','
      prefix+=JSON.stringify(name)+':['
      const rows=name==='media'?media:tables[name]
      const groupSize=name==='media'?1:name==='notes'?32:256
      for(let i=0;i<rows.length;i+=groupSize){
        if(prefix){yield new Blob([prefix]);prefix=''}
        if(name==='media'){
          // A vírgula faz parte do bloco. Só reutilize na mesma posição.
          const prior=known?.[i]
          if(prior){
            if(prior.id!==rows[i].id||!prior.part)throw Error('integrity')
            yield prior.part
            continue
          }
          remember(rows[i].id)
        }
        const batch=JSON.stringify(rows.slice(i,i+groupSize)).slice(1,-1)
        yield new Blob([i?',':'',batch])
      }
      prefix+=']'
    }
    yield new Blob([prefix+'}'])
  }else{
    // Resynchronise chunk boundaries after a changed ZIP entry.
    const bytes=new Uint8Array(await blob.arrayBuffer())
    let start=0,rolling=0
    for(let i=0;i<bytes.length;i++){
      rolling=((rolling<<1)+Math.imul(bytes[i]+1,0x9e3779b1))|0
      const len=i+1-start
      if(len>=2**20||(len>=65536&&(rolling&262143)===0)){
        yield blob.slice(start,i+1);start=i+1
      }
    }
    if(start<blob.size)yield blob.slice(start)
  }
}
export async function prepare(blob,previous,mobile,upload,known){
  const reusable=new Map((previous||[]).map(p=>[p.sha,p]))
  const parts=[],media=[]
  let mediaId
  for await(const block of split(blob,mobile,id=>{mediaId=id},known)){
    if(!(block instanceof Blob)){
      if(reusable.get(block.sha)!==block)throw Error('integrity')
      parts.push(block)
      media.push(known[media.length])
      continue
    }
    const sha=await hash(block)
    let p=reusable.get(sha)
    if(!p){
      p={sha,size:block.size,id:'part-'+crypto.randomUUID()}
      await upload(p.id,block)
      reusable.set(sha,p)
    }
    if(mediaId!=null){media.push({id:mediaId,part:p});mediaId=null}
    parts.push(p)
  }
  const result=new Blob([signature,JSON.stringify(parts)])
  await manifest(result)
  return {result,parts,media}
}
