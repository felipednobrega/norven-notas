import React,{useState,useRef,useEffect} from 'react'
import {ArrowUp,ArrowDown,CheckSquare,GripVertical} from 'lucide-react'
import './organize.css'

// Preferências locais por espaço SQLite. Serializar gravações impede que
// uma posição antiga termine de salvar depois da última ação de arrastar.
export function useLayout({api,toast,setSort,refresh}){
  const [layout,set]=useState({order:[],hidden:[],books:[]})
  const latest=useRef(layout),pending=useRef(Promise.resolve())
  useEffect(()=>{
    let alive=true
    api('/layout').then(data=>{
      if(!alive||!Array.isArray(data?.order)||latest.current.changed)return
      latest.current={...latest.current,...data,hidden:Array.isArray(data.hidden)?data.hidden:[],books:Array.isArray(data.books)?data.books:[]}
      set(latest.current)
      if(data.manual)setSort('manual')
    }).catch(e=>toast(e.message))
    return ()=>{alive=false}
  },[])
  function update(patch){
    const next={...latest.current,...patch}
    latest.current={...next,changed:true}
    set(latest.current)
    const body=JSON.stringify({...next,changed:undefined})
    pending.current=pending.current.then(async()=>{
      await api('/layout',{method:'POST',body})
      if(patch.order)refresh()
    }).catch(()=>toast('Não foi possível salvar a organização neste aparelho.'))
  }
  return [layout,update]
}

export function BookOrder({tree,update}){
  function move(book,delta){
    const peers=tree.filter(b=>b.parent_id===book.parent_id)
    const other=peers[peers.indexOf(book)+delta]
    if(!other)return
    const ids=tree.map(b=>b.id),a=ids.indexOf(book.id),b=ids.indexOf(other.id)
    ;[ids[a],ids[b]]=[ids[b],ids[a]]
    update({books:ids})
  }
  return tree.map(book=>{
    const peers=tree.filter(b=>b.parent_id===book.parent_id)
    return <div className="nv-book-order" key={book.id}>
      <span>{book.name}</span>
      <button aria-label={'Subir '+book.name} disabled={peers[0]===book} onClick={()=>move(book,-1)}><ArrowUp size={14}/></button>
      <button aria-label={'Descer '+book.name} disabled={peers.at(-1)===book} onClick={()=>move(book,1)}><ArrowDown size={14}/></button>
    </div>
  })
}

export function useOrganize(props,layout,update){
  const {notes,api,refresh,toast,view,sort,book,tag,query,kind,state}=props
  const [ids,select]=useState(null),[busy,setBusy]=useState(false)
  const drag=useRef(null)
  useEffect(()=>select(null),[view,book,tag,query,kind,sort])
  const manual=sort==='manual'&&view!=='recent'&&!book&&!tag&&!query&&!kind&&view==='all'
  function move(id,to){
    if(!manual||!id||id===to)return
    const pinned=!!notes.find(x=>x.id===id)?.pinned
    const rows=notes.filter(n=>!!n.pinned===pinned).map(n=>n.id)
    const a=rows.indexOf(id),b=rows.indexOf(to)
    if(a<0||b<0)return
    rows.splice(a,1);rows.splice(b,0,id)
    const ranked=new Set(rows)
    update({order:[...rows,...layout.order.filter(x=>!ranked.has(x))],manual:true})
  }
  async function apply(action,target){
    if(!ids?.length||busy)return
    setBusy(true)
    try{
      await api('/notes/batch',{method:'POST',body:JSON.stringify({action,ids,target})})
      select(null);refresh();toast(ids.length+' nota(s) atualizada(s).')
    }catch(e){toast(e.message)}finally{setBusy(false)}
  }
  function controls(n){
    if(ids)return <label className="nv-choose"><input disabled={busy} type="checkbox" checked={ids.includes(n.id)}
      onChange={()=>select(ids.includes(n.id)?ids.filter(x=>x!==n.id):[...ids,n.id])}/>Selecionar</label>
    if(!manual)return null
    const i=notes.indexOf(n)
    return <div className="nv-move" draggable onDragStart={e=>{drag.current=n.id;e.dataTransfer.setData('text/plain',n.id)}} onDragEnd={()=>drag.current=null}>
      <GripVertical size={16}/>Mover
      {[-1,1].map(dir=>{
        const next=notes[i+dir]
        return <button key={dir} aria-label={dir===1?'Mover nota para baixo':'Mover nota para cima'}
          disabled={!next||!!next.pinned!==!!n.pinned} onClick={()=>move(n.id,next?.id)}>{dir===1?<ArrowDown size={16}/>:<ArrowUp size={16}/>}</button>
      })}
    </div>
  }
  const drop=n=>manual?{onDragOver:e=>{if(drag.current)e.preventDefault()},onDrop:e=>{e.preventDefault();move(drag.current,n.id);drag.current=null}}:{}
  const trigger=notes.length>0&&view!=='trash'&&<button aria-label="Selecionar notas" aria-pressed={!!ids} onClick={()=>select(ids?null:[])}><CheckSquare size={16}/></button>
  const toolbar=ids&&<div className="nv-batch">
    <strong>{ids.length} selecionadas</strong>
    <button disabled={busy} onClick={()=>select(ids.length?[]:notes.slice(0,500).map(n=>n.id))}>{ids.length?'Limpar':'Marcar visíveis'}</button>
    <select aria-label="Ação em lote" disabled={busy||!ids.length} value="" onChange={e=>apply(e.target.value)}>
      <option disabled value="">Ações…</option>
      <option value="favorite">Favoritar</option><option value="unfavorite">Remover favoritas</option>
      {view==='archived'?<option value="unarchive">Desarquivar</option>:<option value="archive">Arquivar</option>}
    </select>
    <select aria-label="Mover seleção" disabled={busy||!ids.length} value="" onChange={e=>apply('move',e.target.value)}>
      <option value="" disabled>Mover para…</option>
      {state.notebooks.map(b=><option value={b.id} key={b.id}>{b.name}</option>)}
    </select>
    <button disabled={busy} onClick={()=>select(null)}>Concluir</button>
  </div>
  return {trigger,toolbar,controls,drop}
}
