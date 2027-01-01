import React, { useEffect, useRef, useState } from "react";
import { Notebook, Star, ListChecks, CalendarDays, Paperclip, MessageCircle,
  Archive, Trash2, CircleHelp, Settings2, Plus, X, ChevronDown, Pencil, HardDrive,
  NotebookText } from "lucide-react";
import { Avatar } from "./profile/ProfileSettings.jsx";
import { Brand } from "./Appearance.jsx";
import {SyncStatus} from "./cloud/Account.jsx";
import {BookOrder} from './Organize.jsx'
import {Pin,Clock3,PanelLeftClose} from 'lucide-react'
import "./sidebar.css";

const sections = [
  ["all", "Todas as notas", NotebookText],
  ["pinned","Fixadas",Pin],
  ["recent","Recentes",Clock3],
  ["favorites", "Favoritas", Star],
  ["tasks", "Tarefas", ListChecks],
  ["agenda", "Agenda", CalendarDays],
  ["attachments", "Anexos", Paperclip],
  ["inbox", "WhatsApp", MessageCircle],
];
function bookTree(books){
  const branches=new Map(), seen=new Set(), result=[]
  for(const book of books){
    const key=book.parent_id || ""
    if(!branches.has(key))branches.set(key,[])
    branches.get(key).push(book)
  }
  function visit(book,depth){
    if(seen.has(book.id))return
    seen.add(book.id)
    result.push({...book,depth})
    for(const child of branches.get(book.id)||[])visit(child,depth+1)
  }
  for(const root of branches.get("")||[])visit(root,0)
  for(const book of books)visit(book,0)
  return result
}

// Drawer e navegação. A biblioteca recebe os dados prontos de main.jsx.
export default function Sidebar({
  layout,update,bookColor,
  profile,
  settings,
  nav,
  state,
  view,
  book,
  counts,
  openBook,
  showModal,
  connected,
  drawer,
  setDrawer,
}) {
  const tree=React.useMemo(()=>{
    const rank=new Map(layout.books.map((id,i)=>[id,i]))
    return bookTree([...state.notebooks].sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity)))
  },[state.notebooks,layout.books])
  const [expanded,expand] = useState(true);
  const touch = useRef(null);
  const panel = useRef(null);
  useEffect(()=>{
    if (!drawer) return;
    const media=matchMedia("(max-width:840px), (pointer:coarse) and (max-width:1024px) and (max-height:540px)");
    const resize=()=>{if(!media.matches)setDrawer(false)};
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    panel.current.querySelector(".elo-mobile").focus({preventScroll:true});
    const list=panel.current.querySelector(".elo-nav");
    // Mostre a seção atual ao reabrir, inclusive com muitos cadernos.
    list.scrollTop=0;
    list.querySelector("[aria-current]")?.scrollIntoView({block:"nearest"});
    media.addEventListener("change",resize);
    return ()=>{
      document.body.style.overflow=previous;
      media.removeEventListener("change",resize);
      if(media.matches && !document.querySelector(".modal"))
        document.querySelector(".elo-drawer-toggle")?.focus({preventScroll:true});
    };
  },[drawer,setDrawer]);
  const link = ([key, label, Icon]) => (
    <button
      key={key}
      data-view={key}
      aria-current={view === key && !book ? "page" : undefined}
      onClick={() => nav(key)}
    >
      <Icon size={18} aria-hidden="true" />
      <span>{label}</span>
      {key === "inbox" && connected && <i aria-label="WhatsApp conectado" />}
      {counts[key] > 0 && <small>{counts[key]}</small>}
    </button>
  );
  return (
    <>
      {drawer && (
        <button
          aria-label="Fechar navegação"
          className="elo-shade"
          tabIndex={-1}
          onClick={() => setDrawer(false)}
        />
      )}
      <aside ref={panel} role={drawer?"dialog":undefined} aria-modal={drawer||undefined}
        onKeyDown={event=>{
          if(!drawer||event.key!=="Tab")return;
          const first=panel.current.querySelector(".elo-mobile");
          const last=panel.current.querySelector('[data-action="help"]');
          if(event.shiftKey ? event.target===first : event.target===last){
            event.preventDefault();
            (event.shiftKey?last:first).focus();
          }
        }} data-folded={!!layout.collapsed} id="library-menu" aria-label="Menu principal"
        className={"elo-sidebar" + (drawer ? " opened" : "")}
        onTouchStart={e=>{touch.current=e.touches.length===1?e.touches[0]:null}}
        onTouchCancel={()=>{touch.current=null}}
        onTouchEnd={e=>{
          const from=touch.current,to=e.changedTouches[0];
          touch.current=null;
          if(drawer && from && from.clientX-to.clientX>72 && Math.abs(from.clientY-to.clientY)<40)setDrawer(false);
        }}>
        <div className="elo-brandbox">
          <button className="nv-hide-rail" aria-label="Recolher menu" onClick={()=>update({collapsed:true})}><PanelLeftClose size={17}/></button>
          <Brand />
          <button
            className="elo-mobile"
            aria-label="Fechar menu"
            onClick={() => setDrawer(false)}
          >
            <X />
          </button>
        </div>
        <button
          className="elo-profile"
          onClick={()=>settings("profile")}
          aria-label="Editar perfil"
        >
          {profile.photo || profile.nickname || profile.name ? (
            <Avatar profile={profile} />
          ) : (
            <span className="user-initials">EU</span>
          )}
          <span>
            <b>{profile.nickname || profile.name || "Meu perfil"}</b>
            <small>Editar perfil</small>
          </span>
          <Pencil size={15} aria-hidden="true" />
        </button>
        <nav aria-label="Biblioteca" className="elo-nav">
          <SyncStatus open={()=>settings("account")}/>
          <h2>Biblioteca</h2>
          {sections.filter(([id])=>!layout.hidden.includes(id)||id===view).map(link)}
          <h2>
            <button className="elo-fold" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
              Cadernos <ChevronDown size={15}/>
            </button>
            <button
              className="elo-add-book"
              onClick={() => {expand(true);openBook()}}
              title="Novo caderno"
              aria-label="Novo caderno"
            >
              <Plus size={18} />
            </button>
          </h2>
          {expanded && tree.map((b) => (
            <button
              title={b.name} key={b.id} data-book={b.id}
              aria-current={book === b.id ? "page" : undefined}
              onClick={() => nav("all", b.id)}
              style={b.depth?{paddingLeft:13+Math.min(4,b.depth)*13}:undefined}
            >
              <Notebook
                size={18}
                color={bookColor(b)}
                fill="currentColor" fillOpacity={0.09}
              />
              <span>{b.name}</span>
              {b.count>0 && <small>{b.count}</small>}
            </button>
          ))}
          <div className="elo-line" aria-hidden="true" />
          {link(["archived", "Arquivadas", Archive])}
          {link(["trash", "Lixeira", Trash2])}

          <button data-action="files" onClick={() => settings("files")}>
            <HardDrive size={19} />
            Arquivos e backup
          </button>
          <details className="nv-customize">
            <summary>Personalizar menu</summary>
            {sections.slice(1).map(([id,name])=><label key={id}>
              <input type="checkbox" checked={!layout.hidden.includes(id)} onChange={e=>update({hidden:e.target.checked?layout.hidden.filter(k=>k!==id):[...layout.hidden,id]})}/>{name}
            </label>)}
            <h2>Ordem dos cadernos</h2>
            <BookOrder tree={tree} update={update}/>
          </details>
        </nav>
        <div className="nv-drawer-foot">
          <button data-action="settings" onClick={() => settings("general")}>
            <Settings2 size={19} />
            Configurações
          </button>
          <button data-action="help" onClick={() => showModal("help")} title="Ajuda" aria-label="Ajuda">
            <CircleHelp size={19} />
          </button>
        </div>
      </aside>
    </>
  );
}
