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

// O lembrete é uma unidade: recorrência, próximo horário e conclusão
// precisam continuar coerentes. O aviso emitido pelo sistema não é edição.
function reminderValue(row){
  return JSON.stringify(['title','description','kind','due_at','end_at','priority','repeat','note_id',
    'alarm','completed','steps','timezone','deleted','anchor_at'].map(k=>row[k]))
}
async function reminderMarks(rows=[]){
  const marks=[]
  for(let i=0;i<rows.length;i+=50){
    marks.push(...await Promise.all(rows.slice(i,i+50).map(async r=>[r.id,await digest(reminderValue(r))])))
  }
  return marks
}
function reminderText(row){
  return [row.deleted?'Excluído':row.completed?'Concluído':'Pendente',row.title,
    new Date(row.due_at).toLocaleString('pt-BR'),row.description,row.alarm?'Com alarme':'Sem alarme',
    'Repetição · '+({daily:'Diária',weekly:'Semanal',monthly:'Mensal',none:'Sem repetição'})[row.repeat],
    'Prioridade · '+({low:'Baixa',normal:'Normal',high:'Alta'})[row.priority],
    row.end_at&&'Fim · '+new Date(row.end_at).toLocaleString('pt-BR'),
    row.timezone,row.note_id&&'Nota vinculada · '+row.note_id,
    row.steps!=='[]'&&row.steps].filter(Boolean).join('\n')
}
function mergeAgenda(local,remote,base,a,b,plan){
  const previous=new Map(base?.reminders),left=new Map(a.reminders),right=new Map(b.reminders)
  const rows=new Map((local.reminders||[]).map(r=>[r.id,r]))
  for(const item of remote.reminders||[]){
    const id=item.id,row=rows.get(id),old=previous.get(id)
    if(!row||!old||left.get(id)===right.get(id))continue
    const changed=left.get(id)!==old
    const localWins=changed&&(right.get(id)===old||plan.choose(id,'Agenda','Lembrete ou compromisso',
      left.get(id),right.get(id),[reminderText(row),reminderText(item)],row,item,row.updated_at>item.updated_at))
    const time=Math.max(row.updated_at,item.updated_at)
    if(localWins)Object.assign(item,row)
    item.updated_at=time
  }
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
    reminders:await reminderMarks(t.reminders),
    profile:profile&&await Promise.all(fields.map(k=>digest(profile[k]))),
    books:t.notebooks.map(b=>[b.id,b.name,b.color]),
    folders:(t.folders||[]).map(f=>[f.book_id,f.parent_id]),
    pins:(t.pins||[]).map(p=>p.note_id)
  }
}

// O plano existe só em memória. Identificar o par pelos resumos impede
// que uma escolha antiga seja aplicada a uma edição feita durante a revisão.
function reviewer(review){
  const pending=[]
  return {
    choose(id,label,field,left,right,values,local,remote,defaultLocal){
      if(!review)return defaultLocal
      const key=JSON.stringify([id,field,left,right])
      const choice=review.choices.get(key)
      if(choice==='local'||choice==='remote')return choice==='local'
      pending.push({key,label,field,values,localTime:local.updated_at,remoteTime:remote.updated_at})
      return defaultLocal
    },
    check(){
      if(!pending.length)return
      review.show(pending)
      throw Error('review')
    }
  }
}
const labels=['Título','Conteúdo','Etiquetas','Caderno','Cor','Favorita','Arquivo','Lixeira']
function preview(note,i,tables){
  if(i===1){
    if(note.content?.startsWith('norven-lock:'))return 'Texto protegido'
    if(note.kind==='checklist'){
      try{return JSON.parse(note.content).map(item=>(item.done?'☑ ':'☐ ')+item.text).join('\n')}catch{}
    }
  }
  if(i===2){try{return JSON.parse(note.tags).join(', ')}catch{}}
  if(i===3)return tables.notebooks.find(b=>b.id===note.notebook_id)?.name||'Sem caderno'
  if(i===4)return ({white:'Padrão',green:'Médio',purple:'Destaque',blue:'Suave',slate:'Grafite'})[note.color]||note.color
  if(i===7)return note.deleted?'Na lixeira':'Manter fora da lixeira'
  return note[groups[i].at(-1)]
}

// Uma alteração unilateral vence mesmo que o relógio do aparelho esteja atrasado.
// Se ambos editaram o mesmo campo, ganha a versão mais recente, com desempate
// pela revisão já gravada. keepVersion preserva a alternativa no histórico.
function mergeNotes(local,remote,base,a,b,plan){
  if(!base?.notes)return
  const previous=new Map(base.notes),here=new Map(a.notes),there=new Map(b.notes)
  const rows=new Map((local.notes||[]).map(n=>[n.id,n]))
  for(const incoming of remote.notes||[]){
    const id=incoming.id,old=previous.get(id),row=rows.get(id)
    if(!row||!old)continue
    const original={...incoming}
    groups.forEach((keys,i)=>{
      const left=here.get(id)[i],right=there.get(id)[i]
      if(left===right)return
      const both=left!==old[i]&&right!==old[i]
      // Uma exclusão simultânea a uma edição não deve esconder o texto novo.
      const deletion=i===7&&((row.deleted&&left!==old[i]&&there.get(id).slice(0,7).some((x,j)=>x!==old[j]))||
        (original.deleted&&right!==old[i]&&here.get(id).slice(0,7).some((x,j)=>x!==old[j])))
      const fallback=left!==old[i]&&(right===old[i]||row.updated_at>original.updated_at)
      const useLocal=both||deletion?plan.choose(id,row.title||original.title||'Sem título',labels[i],
        deletion?here.get(id):left,deletion?there.get(id):right,
        [preview(row,i,local),preview(original,i,remote)],row,original,fallback):fallback
      if(useLocal){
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

export async function reconcile(local,remote,base,review){
  const plan=reviewer(review)
  const a=await baseline(local),b=await baseline(remote)
  mergeNotes(local,remote,base,a,b,plan)
  mergeAgenda(local,remote,base,a,b,plan)
  const profile=local.user_profile?.[0],incoming=remote.user_profile?.[0]
  if(profile&&incoming){
    const merged={...incoming,updated_at:Math.max(profile.updated_at,incoming.updated_at)}
    fields.forEach((field,i)=>{
      const changedHere=base?.profile?base.profile[i]!==a.profile[i]:!!a.profile[i]
      const changedThere=base?.profile?base.profile[i]!==b.profile[i]:!!b.profile[i]
      const fallback=changedHere&&(!changedThere||profile.updated_at>incoming.updated_at)
      const collision=base?.profile&&changedHere&&changedThere&&a.profile[i]!==b.profile[i]
      const useLocal=collision?plan.choose('profile','Seu perfil',['Nome','Apelido','E-mail','Foto'][i],
        a.profile[i],b.profile[i],[profile[field],incoming[field]],profile,incoming,fallback):fallback
      if(useLocal)merged[field]=profile[field]
    })
    remote.user_profile=[merged]
  }
  const pins=ids=>ids.map(id=>[id,true])
  remote.pins=reconcileLinks(pins(base?.pins||[]),pins(a.pins),pins(b.pins)).map(([note_id])=>({note_id}))
  const parents=new Map(base?.folders),hereParent=new Map(a.folders),thereParent=new Map(b.folders)
  const names=new Map([...a.books,...b.books].map(([id,name])=>[id,name]))
  const merged=new Map(reconcileLinks(base?.folders,a.folders,b.folders))
  for(const [id] of base?.books||[]){
    const old=parents.get(id),left=hereParent.get(id),right=thereParent.get(id)
    if(left===right||left===old||right===old)continue
    if(!plan.choose(id,names.get(id),'Caderno pai',left,right,[names.get(left)||'Raiz',names.get(right)||'Raiz'],{},{},true)){
      if(right)merged.set(id,right)
      else merged.delete(id)
    }
  }
  // Dois movimentos válidos em separado (A em B, B em A) podem formar
  // um ciclo. Nesse caso, escolha uma das duas estruturas completas.
  const seen=new Set()
  let cycle=false
  for(const id of merged.keys()){
    const path=new Set()
    let node=id
    while(merged.has(node)&&!seen.has(node)){
      if(path.has(node)){cycle=true;break}
      path.add(node);node=merged.get(node)
    }
    for(const n of path)seen.add(n)
    if(cycle)break
  }
  let links=merged
  if(cycle){
    const describe=map=>Array.from(map,([child,parent])=>names.get(child)+' → '+names.get(parent)).join('\n')
    const useLocal=plan.choose('folders','Cadernos','Movimentos incompatíveis',a.folders,b.folders,
      [describe(hereParent),describe(thereParent)],{},{},true)
    links=useLocal?hereParent:thereParent
  }
  remote.folders=Array.from(links,([book_id,parent_id])=>({book_id,parent_id}))
  const previous=new Map((base?.books||[]).map(([id,...v])=>[id,v]))
  const here=new Map(local.notebooks.map(row=>[row.id,row]))
  for(const book of remote.notebooks){
    const old=previous.get(book.id),row=here.get(book.id)
    if(row&&old){
      if(row.name!==old[0]&&(book.name===old[0]||row.name===book.name||
        plan.choose(book.id,'Caderno','Nome do caderno',row.name,book.name,[row.name,book.name],row,book,true)))book.name=row.name
      if(row.color!==old[1]&&(book.color===old[1]||row.color===book.color||
        plan.choose(book.id,book.name,'Cor do caderno',row.color,book.color,
          [preview(row,4,local),preview(book,4,remote)],row,book,true)))book.color=row.color
    }
  }
  plan.check()
  return b
}

export async function pull(store,head,owner,api,snapshot,base,review){
  const incoming=JSON.parse(await (await store.download(head.revision)).text())
  if(incoming.format!=='elo-mobile'||incoming.version!==1||incoming.owner&&incoming.owner!==owner)throw Error('workspace')
  const local=await snapshot()
  const before=await fingerprint(local.tables)
  const equal=before===await fingerprint(incoming.tables)
  if(base?.fingerprint&&equal&&!incoming.media?.length&&
      JSON.stringify(local.tables.revisions)===JSON.stringify(incoming.tables.revisions)){
    return {base:await baseline(incoming.tables),changed:false,dirty:false}
  }
  const next=await reconcile(local.tables,incoming.tables,base,review)
  await api('/backup/merge',{method:'POST',body:JSON.stringify({...incoming,owner,expectedGeneration:local.generation})})
  // A mesclagem pode manter notas locais ausentes na nuvem. Só confirmar
  // depois de comparar o resultado realmente persistido com a origem.
  const merged=await snapshot()
  const after=await fingerprint(merged.tables)
  return {base:next,changed:before!==after,dirty:after!==next.fingerprint}
}
