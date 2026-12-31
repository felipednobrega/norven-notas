// Project just the fields that lack independent timestamps. Keep a digest,
// never a second copy of the profile photo, in the device's sync metadata.
const fields=['name','nickname','email','photo']
// Conteúdo e tipo formam uma unidade (texto livre, lista ou texto protegido).
// Cada grupo pode mudar em um aparelho diferente. A base armazena somente
// resumos dos campos, nunca outra cópia do texto da nota.
const groups=[['title'],['kind','content'],['tags'],['notebook_id'],['color'],['favorite'],['archived'],['deleted']]
async function digest(value){
  if(!value)return ''
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
}
// Compara o que o usuário vê, sem depender da ordem física do SQLite, do índice
// de busca ou da data de criação dos quatro cadernos que cada instalação cria.
export function fingerprint(t){
  const names=['notes','notebooks','chats','messages','attachments','note_messages',
    'dismissed_messages','reminders','user_profile','folders','pins']
  const tables=names.map(name=>(t[name]||[]).map(row=>{
    const keys=Object.keys(row).filter(k=>k!=='search_text'&&k!=='created_at').sort()
    return JSON.stringify(keys.map(k=>[k,row[k]]))
  }).sort())
  return digest(JSON.stringify(tables))
}

async function noteMarks(notes=[]){
  const marks=[]
  for(let i=0;i<notes.length;i+=50){
    const batch=notes.slice(i,i+50)
    const rows=await Promise.all(batch.map(async note=>{
      const hashes=await Promise.all(groups.map(async keys=>{
        const value=JSON.stringify(keys.map(k=>note[k]))
        // IDs, flags e cores já são curtos. Só resumir campos de texto.
        if(!['title','kind','tags'].includes(keys[0]))return value
        return (await digest(value)).slice(0,24)
      }))
      return [note.id,hashes]
    }))
    marks.push(...rows)
  }
  return marks
}

export async function baseline(t){
  const profile=t.user_profile?.[0]
  const notes=t.notes||[]
  return {
    counts:{active:notes.filter(n=>!n.deleted&&!n.archived).length,
      archived:notes.filter(n=>!n.deleted&&n.archived).length,
      trash:notes.filter(n=>n.deleted).length},
    fingerprint:await fingerprint(t),
    notes:await noteMarks(t.notes),
    profile:profile&&await Promise.all(fields.map(k=>digest(profile[k]))),
    books:t.notebooks.map(b=>[b.id,b.name,b.color]),
    folders:(t.folders||[]).map(f=>[f.book_id,f.parent_id]),
    pins:(t.pins||[]).map(p=>p.note_id)
  }
}

// Uma alteração unilateral vence mesmo que o relógio do aparelho esteja atrasado.
// Se ambos editaram o mesmo campo, ganha a versão mais recente, com desempate
// pela revisão já gravada. keepVersion preserva a alternativa no histórico.
function mergeNotes(local,remote,base,a,b){
  if(!base?.notes)return
  const previous=new Map(base.notes),here=new Map(a.notes),there=new Map(b.notes)
  const rows=new Map((local.notes||[]).map(n=>[n.id,n]))
  for(const incoming of remote.notes||[]){
    const id=incoming.id,old=previous.get(id),row=rows.get(id)
    if(!row||!old)continue
    const original={...incoming}
    groups.forEach((keys,i)=>{
      const left=here.get(id)[i],right=there.get(id)[i]
      if(left!==old[i]&&(right===old[i]||row.updated_at>original.updated_at)){
        for(const key of keys)incoming[key]=row[key]
      }
    })
    if(original.title!==incoming.title||original.content!==incoming.content||original.kind!==incoming.kind){
      remote.revisions??=[]
      remote.revisions.push({id:'remote-'+id+'-'+original.updated_at,note_id:id,
        title:original.title,content:original.content,kind:original.kind,saved_at:original.updated_at})
    }
    incoming.updated_at=Math.max(original.updated_at,row.updated_at)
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
  mergeNotes(local,remote,base,a,b)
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
  const before=await fingerprint(local.tables)
  const equal=before===await fingerprint(incoming.tables)
  if(base?.fingerprint&&equal&&!incoming.media?.length&&
      JSON.stringify(local.tables.revisions)===JSON.stringify(incoming.tables.revisions)){
    return {base:await baseline(incoming.tables),changed:false,dirty:false}
  }
  const next=await reconcile(local.tables,incoming.tables,base)
  await api('/backup/merge',{method:'POST',body:JSON.stringify({...incoming,owner,expectedGeneration:local.generation})})
  // A mesclagem pode manter notas locais ausentes na nuvem. Só confirmar
  // depois de comparar o resultado realmente persistido com a origem.
  const merged=await snapshot()
  const after=await fingerprint(merged.tables)
  return {base:next,changed:before!==after,dirty:after!==next.fingerprint}
}
