// Project just the fields that lack independent timestamps. Keep a digest,
// never a second copy of the profile photo, in the device's sync metadata.
const fields=['name','nickname','email','photo']
async function digest(value){
  if(!value)return ''
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
}
export async function baseline(t){
  const profile=t.user_profile?.[0]
  return {
    profile:profile&&await Promise.all(fields.map(k=>digest(profile[k]))),
    books:t.notebooks.map(b=>[b.id,b.name,b.color]),
    folders:(t.folders||[]).map(f=>[f.book_id,f.parent_id]),
    pins:(t.pins||[]).map(p=>p.note_id)
  }
}

function reconcileLinks(previous,local,remote){
  const before=new Map(previous),here=new Map(local),out=new Map(remote)
  for(const id of new Set([...before.keys(),...here.keys()])){
    if(here.get(id)===before.get(id))continue
    if(here.has(id))out.set(id,here.get(id))
    else out.delete(id)
  }
  return [...out]
}

export async function reconcile(local,remote,base){
  const a=await baseline(local),b=await baseline(remote)
  const profile=local.user_profile?.[0],incoming=remote.user_profile?.[0]
  if(profile&&incoming){
    const merged={...incoming,updated_at:Math.max(profile.updated_at,incoming.updated_at)}
    fields.forEach((field,i)=>{
      const changedHere=base?.profile?base.profile[i]!==a.profile[i]:!!a.profile[i]
      const changedThere=base?.profile?base.profile[i]!==b.profile[i]:!!b.profile[i]
      if(changedHere&&(!changedThere||profile.updated_at>incoming.updated_at))merged[field]=profile[field]
    })
    remote.user_profile=[merged]
  }
  const pins=ids=>ids.map(id=>[id,true])
  remote.pins=reconcileLinks(pins(base?.pins||[]),pins(a.pins),pins(b.pins)).map(([note_id])=>({note_id}))
  remote.folders=reconcileLinks(base?.folders,a.folders,b.folders).map(([book_id,parent_id])=>({book_id,parent_id}))
  const previous=new Map((base?.books||[]).map(([id,...v])=>[id,v]))
  const here=new Map(local.notebooks.map(row=>[row.id,row]))
  for(const book of remote.notebooks){
    const old=previous.get(book.id),row=here.get(book.id)
    if(row&&old){
      if(row.name!==old[0])book.name=row.name
      if(row.color!==old[1])book.color=row.color
    }
  }
  return b
}

export async function pull(store,head,owner,api,snapshot,base){
  const incoming=JSON.parse(await (await store.download(head.revision)).text())
  if(incoming.format!=='elo-mobile'||incoming.version!==1||incoming.owner&&incoming.owner!==owner)throw Error('workspace')
  const local=await snapshot()
  const next=await reconcile(local.tables,incoming.tables,base)
  await api('/backup/merge',{method:'POST',body:JSON.stringify({...incoming,owner})})
  return next
}
