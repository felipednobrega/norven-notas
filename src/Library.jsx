import {SyncButton,enabled as cloudEnabled} from './cloud/Account.jsx'
import React, { useState, useEffect, useRef } from "react";
import {
  Notebook,
  Star,
  ListChecks,
  CalendarDays,
  Paperclip,
  MessageCircle,
  Archive,
  Trash2,
  Plus,
  X,
  Search,
  Menu,
  ChevronDown,
  ArrowRight,
  FileText,
  Upload,
  LayoutGrid,
  List,
  Pencil,
  Tags,
  Ellipsis,
  ArchiveRestore,
  RotateCcw,
  HardDrive,
  Clock3,
  ArrowDownWideNarrow,
  NotebookText,
  ExternalLink,
  PenLine, Pin, LockKeyhole,
  ArrowUp,
} from "lucide-react";
import {useLayout,useOrganize} from './Organize.jsx'
import {isLocked} from "./locked.js";
import Preview from "./Preview.jsx";
import Sidebar from "./Sidebar.jsx";
import { ThemeToggle } from "./Appearance.jsx";
import "./library.css";

const types = [
  ["", "Todas"],
  ["text", "Texto"],
  ["checklist", "Listas"],
  ["chat", "WhatsApp"],
];
// Os nomes das cores antigas são parte do formato dos backups.
const notebookColors = {
  purple: "var(--accent)",
  blue: "color-mix(in srgb, var(--accent) 33%, var(--muted))",
  green: "color-mix(in srgb, var(--accent) 65%, var(--ink))",
  amber: "var(--accent)",
  slate: "var(--muted)",
};
const emptyViews = {
  pinned:['Nenhuma nota fixada','Use o alfinete no cartão para fixar uma nota.'],
  recent:['Nenhuma nota recente','Suas notas aparecem aqui por ordem de edição.'],
  trash: [
    "Lixeira vazia",
    "Quando você excluir uma nota, poderá restaurá-la aqui.",
  ],
  archived: [
    "Nenhuma nota arquivada",
    "Use o menu de uma nota para arquivar o que quiser guardar.",
  ],
  favorites: [
    "Nenhuma favorita ainda",
    "Clique na estrela de uma nota para encontrá-la aqui.",
  ],
  attachments: [
    "Nenhum anexo ainda",
    "Use o clipe no editor para anexar arquivos a uma nota.",
  ],
  tasks: [
    "Nenhuma lista de tarefas",
    "Crie uma lista e marque os itens à medida que concluir cada um.",
  ],
  all: [
    "Comece uma nota",
    "Crie uma nota de texto ou use a seta ao lado de Nova nota para ver outras opções.",
  ],
};

const bookColor = (b) => notebookColors[b?.color] || notebookColors.slate;
function Today({ profile, nav, api, rev,layout,update,counts }) {
  const [reminders, setReminders] = useState(null);
  const [collapsed,collapse]=useState(()=>window.matchMedia('(orientation:landscape) and (max-height:480px)').matches)
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);
  useEffect(() => {
    let cancelled = false;
    api("/reminders?status=all")
      .then((r) => {
        if (!cancelled) setReminders(r.reminders);
      })
      .catch(() => {
        if (!cancelled) setReminders(null);
      });
    return () => {
      cancelled = true;
    };
  }, [api, rev]);
  const [tasks,setTasks]=useState(null)
  useEffect(()=>{
    if(layout.summary!==2)return
    let active=true
    api('/task-totals').then(item=>{if(active)setTasks(item)}).catch(()=>{if(active)setTasks(null)})
    return ()=>{active=false}
  },[api,rev,layout.summary])
  const today = reminders?.filter(
    (r) =>
      !r.completed &&
      !r.deleted &&
      new Date(r.due_at).toDateString() === now.toDateString(),
  ).length;
  const late = reminders?.filter(
    (r) =>
      !r.completed &&
      !r.deleted &&
      r.due_at < new Date(now).setHours(0, 0, 0, 0),
  ).length;
  const next=reminders?.filter(r=>r.kind==='event'&&!r.deleted&&!r.completed&&r.due_at>=now.getTime()).sort((a,b)=>a.due_at-b.due_at)[0]
  const hour = now.getHours();
  const name = profile.nickname || profile.name?.split(" ")[0];
  const greeting =
    hour < 5 || hour >= 18 ? "Boa noite" : hour < 12 ? "Bom dia" : "Boa tarde";
  return (
    <section className="elo-today" data-compact={collapsed} aria-label="Resumo de hoje">
      <button type="button" className="nv-greeting-toggle" aria-expanded={!collapsed}
        aria-label={collapsed?'Expandir saudação':'Recolher saudação'} onClick={()=>collapse(!collapsed)}>
        <ChevronDown size={17}/>
      </button>
      <div>
        <CalendarDays size={16} />
        <time>
          {now.toLocaleDateString("pt-BR", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </time>
      </div>
      <h2 title={name}>
        {greeting}
        {name ? ", " + name : ""}!
      </h2>
      {!collapsed&&<button className="nv-summary-toggle" title="Alternar entre lembretes, compromisso e tarefas" aria-label="Alternar resumo" onClick={()=>update({summary:((layout.summary||0)+1)%3})}><Ellipsis size={18}/></button>}
      {layout.summary===1?<button className="nv-upcoming" onClick={()=>nav("agenda")}>{next?new Date(next.due_at).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})+' · '+next.title:'Sem próximos compromissos'}</button>:
       layout.summary===2?<button onClick={()=>nav("tasks")}>{tasks?.total!=null?tasks.done+" de "+tasks.total+" tarefas concluídas":"Minhas tarefas"} <ArrowRight size={16}/></button>:
      <button onClick={() => nav("agenda")}>
        {late
          ? late + (late === 1 ? " lembrete atrasado" : " lembretes atrasados")
          : today === 0
            ? "Sem lembretes para hoje"
            : today
              ? today +
                (today === 1 ? " lembrete para hoje" : " lembretes para hoje")
              : "Abrir minha agenda"}
        <ArrowRight size={16} />
      </button>}
    </section>
  );
}

let draftWrites=Promise.resolve()
// O rascunho fica no dispositivo até a criação da nota definitiva.
function QuickNote({create, drafts, destination, empty, onImport, api, toast}) {
  const path="/drafts/"+encodeURIComponent(destination)
  const touched=useRef(false)
  useEffect(()=>{
    let mounted=true
    if(!drafts.has(destination)){
      draftWrites.then(()=>api(path)).then(data=>{
        if(!mounted||touched.current||!data.text)return
        drafts.set(destination,data)
        setText(data.text)
        setList(!!data.list)
      }).catch(()=>toast("Não foi possível ler o rascunho."))
    }
    return ()=>{mounted=false}
  },[destination])
  const [text,setText]=useState(()=>drafts.get(destination)?.text || "");
  const [list,setList]=useState(()=>drafts.get(destination)?.list || false);
  const [saving,setSaving]=useState(false);
  const field=useRef(null);
  const sending=useRef(false);
  function update(value,mode){
    touched.current=true
    const next={text:value,list:mode}
    drafts.set(destination,next)
    draftWrites=draftWrites.then(()=>{
      if(drafts.get(destination)!==next)return
      return api(path,{method:"POST",body:JSON.stringify(next)})
    }).catch(()=>toast("Falha ao guardar o rascunho. Salve como nota."))
    setText(value);
    setList(mode);

  }
  async function save(){
    if(sending.current || !text.trim())return;
    sending.current=true;
    setSaving(true);
    try{
      if(await create(list?"checklist":"text",text)){
        update("",false);
        field.current?.blur();
      }
    }finally{sending.current=false;setSaving(false)}
  }
  return <section className={"nv-quick"+(empty?" welcome":"")+(text?" editing":"")} aria-label="Criação rápida">
    {empty && <div className="nv-intro">
      <h2>O que você quer lembrar?</h2>
      <p>Escreva uma nota ou crie uma lista com um item por linha.</p>
    </div>}
    <div className="nv-capture">
      <div className="nv-entry">
        {list?<ListChecks size={19}/>:<PenLine size={18}/>}
        <textarea ref={field} rows={1} aria-label={list?"Lista rápida":"Nota rápida"}
          placeholder={list?"Um item por linha…":"Escreva uma nota rápida…"}
          value={text} readOnly={saving} onChange={e=>update(e.target.value,list)}
          onKeyDown={e=>{
            if(e.key==="Escape")e.currentTarget.blur();
            if((e.ctrlKey||e.metaKey)&&e.key==="Enter"&&!e.nativeEvent.isComposing){e.preventDefault();save()}
          }}/>
        <button className="nv-save" disabled={!text.trim()||saving} aria-label={list?"Salvar lista rápida":"Salvar nota rápida"} title="Salvar (Ctrl + Enter)" onClick={save}><ArrowUp size={19}/></button>
      </div>
      <div className="nv-actions">
        <button disabled={saving} aria-pressed={!list} onClick={()=>{update(text,false);field.current.focus()}}><FileText size={16}/>Nota</button>
        <button disabled={saving} aria-pressed={list} onClick={()=>{update(text,true);field.current.focus()}}><ListChecks size={17}/>Lista</button>
        {!text && <button onClick={onImport}><Upload size={16}/>Importar</button>}
        {text && <small>{saving?"Salvando…":"Rascunho"}</small>}
      </div>
    </div>
  </section>
}

function noteDate(value) {
  const when = new Date(value),
    now = new Date();
  if (when.toDateString() === now.toDateString())
    return (
      "Hoje, " +
      when.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    );
  now.setDate(now.getDate() - 1);
  if (when.toDateString() === now.toDateString()) return "Ontem";
  return when.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    ...(when.getFullYear() !== new Date().getFullYear()
      ? { year: "numeric" }
      : {}),
  });
}
function Checklist({ note, modify, api, toast }) {
  const [saving, setSaving] = useState(false);
  let items;
  try {
    items = JSON.parse(note.content || "[]");
  } catch {}
  if (
    !Array.isArray(items) ||
    items.some((item) => typeof item?.text !== "string")
  )
    return <p>Não foi possível ler esta lista.</p>;
  const done = items.filter((i) => i.done).length;
  async function toggle(index) {
    setSaving(true);
    try {
      const latest = await api("/notes/" + note.id);
      if (
        latest.content !== note.content ||
        latest.deleted ||
        latest.kind !== "checklist"
      ) {
        toast("A lista mudou. Abra a nota para conferir as alterações.");
        return;
      }
      await modify(note, {
        content: JSON.stringify(
          items.map((item, i) =>
            i === index ? { ...item, done: !item.done } : item,
          ),
        ),
      });
    } catch (e) {
      toast(e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="elo-checks">
      {items.slice(0, 3).map((item, i) => (
        <label key={i}>
          <input
            type="checkbox"
            checked={item.done}
            disabled={saving || note.deleted}
            onChange={() => toggle(i)}
          />
          <span>{item.text || "Tarefa sem título"}</span>
        </label>
      ))}
      {items.length > 0 && (
        <div>
          <progress
            value={done}
            max={items.length}
            aria-label="Progresso das tarefas"
          />
          {done}/{items.length}
        </div>
      )}
    </div>
  );
}
// Cartão compartilhado por lista e grade. Mutações seguem pelo callback modify.
function NoteCard({
  organize,
  note: n,
  tag, setTag,
  notebook,
  menu,
  setMenu,
  modify,
  setEditing,
  api,
  toast,
  nav,
}) {
  const active = menu === n.id;
  const actions=useRef(null)
  React.useLayoutEffect(()=>{
    if(!active)return
    const panel=actions.current
    function position(){
      const box=panel.parentElement.getBoundingClientRect()
      const bottom=window.innerHeight-box.bottom-14,top=box.top-14
      const above=bottom<panel.scrollHeight+2 && top>bottom
      const space=above?top:bottom
      panel.style.top=above?'auto':'calc(100% + 6px)'
      panel.style.bottom=above?'calc(100% + 6px)':'auto'
      panel.style.maxHeight=Math.max(44,space)+'px'
      panel.style.right=Math.min(0,box.right-panel.offsetWidth-8)+'px'
    }
    position()
    window.addEventListener('resize',position)
    return ()=>window.removeEventListener('resize',position)
  },[active])
  const open = () => {
    setMenu("");
    setEditing(n);
  };
  const change = (fields) => {
    setMenu("");
    modify(n, fields);
  };
  const favorite = n.favorite
    ? "Remover das favoritas"
    : "Adicionar às favoritas";
  return (
    <article {...organize.drop(n)}
      data-pinned={!!n.pinned} className={"elo-card tone-" + n.color + (active ? " with-menu" : "")}
    >
      {organize.controls(n)}
      <div className="elo-card-head">
        <button
          className="elo-card-book"
          onClick={() => nav("all", n.notebook_id)}
        >
          <Notebook size={15} color={bookColor(notebook)} />
          <span>{notebook?.name}</span>
        </button>
        {!n.deleted && (
          <button
            className="elo-star"
            title={favorite}
            aria-label={favorite}
            aria-pressed={n.favorite}
            onClick={() => change({ favorite: !n.favorite })}
          >
            <Star size={18} fill={n.favorite ? "currentColor" : "none"} />
          </button>
        )}
        <div data-popover>
          <button
            className="elo-more"
            aria-label={"Ações de " + n.title}
            aria-expanded={active}
            onClick={() => setMenu(active ? "" : n.id)}
          >
            <Ellipsis size={19} />
          </button>
          {active && (
            <div className="elo-dropdown nv-actions-menu" ref={actions}>
              <button onClick={open}>
                <ExternalLink />
                Abrir nota
              </button>
              {!n.deleted && <button onClick={()=>change({pinned:!n.pinned})}><Pin/>{n.pinned?"Desafixar":"Fixar no topo"}</button>}
              {!n.deleted && (
                <button onClick={() => change({ archived: !n.archived })}>
                  {n.archived ? <ArchiveRestore /> : <Archive />}
                  {n.archived ? "Desarquivar" : "Arquivar"}
                </button>
              )}
              <button
                className={n.deleted ? "elo-restore" : "elo-trash"}
                onClick={() => change({ deleted: !n.deleted })}
              >
                {n.deleted ? <RotateCcw /> : <Trash2 />}
                {n.deleted ? "Restaurar" : "Mover para lixeira"}
              </button>
            </div>
          )}
        </div>
      </div>
      <h3>
        <button className="elo-card-title" onClick={open}>
          {!!n.pinned && <Pin size={15} aria-label="Fixada"/>} {n.title || "Nota sem título"}
        </button>
      </h3>
      {n.content?.startsWith("norven-lock:1:") ? <p><LockKeyhole size={14}/> Conteúdo protegido por senha</p> : n.kind === "checklist" ? (
        <Checklist note={n} {...{ modify, api, toast }} />
      ) : (
        <p>
          {n.content?.replace(/\n\s*\n/g, " ") ||
            (n.message_count ? "Mensagens do WhatsApp" : "")}
        </p>
      )}
      {n.preview_id&&n.preview_mime&&!isLocked(n)&&<Preview key={n.preview_id} id={n.preview_id} mime={n.preview_mime} open={open}/>}
      {n.reminder_due!=null&&!n.deleted&&<button className="nv-note-due" onClick={()=>nav('agenda')}
        aria-label={"Abrir agenda, lembrete em "+new Date(n.reminder_due).toLocaleString("pt-BR")}>
        <CalendarDays size={14}/>{new Date(n.reminder_due).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}
      </button>}
      <div className="elo-tags">
        {n.tags.slice(0, 3).map((t) => (
          <button key={t} aria-label={"Filtrar por #"+t} aria-pressed={tag===t}
            onClick={()=>setTag(tag===t?"":t)}>#{t}</button>
        ))}
        {n.tags.length > 3 && <span>+{n.tags.length - 3}</span>}
      </div>
      <footer>
        <Clock3 size={13} />
        <time>{noteDate(n.updated_at)}</time>
        {!n.deleted && <button className="nv-pin" aria-pressed={!!n.pinned}
          aria-label={n.pinned?"Desafixar nota":"Fixar nota no topo"}
          title={n.pinned?"Desafixar":"Fixar no topo"}
          onClick={()=>change({pinned:!n.pinned})}>
          <Pin size={15} fill={n.pinned?"currentColor":"none"}/>
        </button>}
        {!!n.attachment_count && (
          <span title="Anexos">
            <Paperclip size={14} />
            {n.attachment_count}
          </span>
        )}
        {!!n.message_count && (
          <span title="Mensagens">
            <MessageCircle size={14} />
            {n.message_count}
          </span>
        )}
      </footer>
    </article>
  );
}

export default function Library(props) {
  const {
    view,
    book,
    state,
    title,
    nav,
    search,
    q,
    setQ,
    query,
    setSelected,
    sort,
    setSort,
    list,
    setList,
    kind,
    setKind,
    tag,
    tags,
    setTag,
    create,
    modify,
    setEditing,
    profile,
    api,
    toast,
    rev,
    openBook,
    notes,
    total,
    loadMore,
    loadingMore,
    agenda,
    inbox,
  } = props;
  const [layout,update]=useLayout(props)
  const organize=useOrganize(props,layout,update)
  const [menu, setMenu] = useState("");
  const [drawer, setDrawer] = useState(false);
  const drafts=useRef(new Map());
  // O widget apenas abre a captura. Não grava nada antes da confirmação.
  useEffect(()=>{
    if(!document.documentElement.classList.contains('native-mobile'))return
    let active=true,subscription,timer
    function capture(event){
      if(!active||event?.url!=='com.elo.notas://capture/new')return
      if(document.querySelector('.modal,.editor,.overlay')){toast('Conclua a edição para iniciar uma nota rápida.');return}
      setDrawer(false);nav('all')
      clearTimeout(timer)
      timer=setTimeout(()=>{const input=document.querySelector('.nv-capture textarea');input?.scrollIntoView({block:'center'});input?.focus()},160)
    }
    import('@capacitor/app').then(async({App})=>{
      if(!active)return
      subscription=await App.addListener('appUrlOpen',capture)
      if(!active){subscription.remove();return}
      capture(await App.getLaunchUrl())
    }).catch(()=>{})
    return ()=>{active=false;clearTimeout(timer);subscription?.remove()}
  },[])
  const destination=book || state.notebooks.find(b=>b.id==="personal")?.id || state.notebooks[0]?.id;
  const top = useRef(null);
  useEffect(() => {
    if (!menu && !drawer) return;
    const outside = (e) => {
      if (!e.target.closest("[data-popover]")) setMenu("");
    };
    const escape = (e) => {
      if (e.key === "Escape") {
        setMenu("");
        setDrawer(false);
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menu, drawer]);
  const dismiss = () => {
    setMenu("");
    setDrawer(false);
  };
  function filterByTag(value) {
    // O cabeçalho fixo não pode cobrir o filtro após o painel perder altura.
    setTag(value);
    window.scrollTo(0, 0);
    top.current?.scrollTo(0, 0);
  }
  function navigate(v, id) {
    dismiss();
    nav(v, id);
    window.scrollTo(0, 0);
    top.current?.scrollTo(0, 0);
  }
  function showModal(m) {
    dismiss();
    props.showModal(m);
  }
  function start(noteKind) {
    dismiss();
    create(noteKind);
  }
  const filtered = !!(query || kind || tag);
  const isNotes = view !== "inbox" && view !== "agenda";
  const notebook = state.notebooks.find((b) => b.id === book);
  const newKind =
    view === "tasks" || kind === "checklist" ? "checklist" : "text";
  const empty = filtered
    ? ["Nenhuma nota encontrada", "Tente outra palavra ou limpe os filtros."]
    : emptyViews[view];
  return (
    <>
      <Sidebar {...{layout,update}}
        bookColor={bookColor}
        {...props}
        nav={navigate}
        {...{ showModal, drawer, setDrawer }}
        openBook={() => {
          dismiss();
          openBook();
        }}
        settings={(section) => {
          dismiss();
          props.settings(section);
        }}
      />
      <section className="workspace" ref={top} inert={drawer || undefined}>
        <header className="elo-top">
          {layout.collapsed&&<button className="nv-show-rail" aria-label="Expandir menu" onClick={()=>update({collapsed:false})}><Menu size={20}/></button>}
          <button
            className="elo-mobile elo-drawer-toggle"
            aria-label="Abrir menu"
            aria-controls="library-menu"
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
          >
            <Menu />
          </button>
          {view === "agenda" ? (
            <span className="elo-agenda-name">Meu espaço / Agenda</span>
          ) : (
            <label className="elo-search">
              <Search size={19} />
              <input
                ref={search}
                type="text"
                aria-label={
                  view === "inbox" ? "Buscar mensagens" : "Buscar notas"
                }
                value={q}
                placeholder={
                  view === "inbox" ? "Buscar..." : "Buscar notas..."
                }
                onChange={(e) => {
                  setQ(e.target.value);
                  setSelected([]);
                }}
              />
              {q ? (
                <button aria-label="Limpar busca" onClick={() => setQ("")}>
                  <X size={16} />
                </button>
              ) : (
                <kbd>{/Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>
              )}
            </label>
          )}
          {cloudEnabled ? <SyncButton toast={toast} refresh={props.refresh}/> : <span className="elo-local">
            <HardDrive size={16} />
            Armazenamento local
          </span>}
          <ThemeToggle {...props.appearance} />
          <div className="elo-new" data-popover>
            <button
              className="elo-create"
              onClick={() => start(newKind)}
              aria-label={newKind === "text" ? "Nova nota" : "Nova lista"}
            >
              <Plus size={19} />
              <span>{newKind === "text" ? "Nova nota" : "Nova lista"}</span>
            </button>
            <button
              aria-label="Mais opções de criação"
              aria-expanded={menu === "new"}
              onClick={() => setMenu(menu === "new" ? "" : "new")}
            >
              <ChevronDown size={16} />
            </button>
            {menu === "new" && (
              <div className="elo-dropdown">
                <button onClick={() => start("text")}>
                  <FileText />
                  Nota de texto
                </button>
                <button onClick={() => start("checklist")}>
                  <ListChecks />
                  Lista de tarefas
                </button>
                <button onClick={() => showModal("private")}><LockKeyhole/>Nota com senha</button>
                <button onClick={() => showModal("import")}>
                  <Upload />
                  Importar arquivo
                </button>
                {[
                  ['Reunião','Participantes\n\nPauta\n\nDecisões\n\nPróximos passos'],
                  ['Projeto','Objetivo\n\nPrazo\n\nEtapas\n\nRecursos'],
                  ['Estudos','Tema\n\nResumo\n\nDúvidas\n\nReferências'],
                ].map(([title,content])=><button key={title} onClick={()=>{dismiss();create('text',undefined,{title,content})}}><FileText/>Modelo · {title}</button>)}
              </div>
            )}
          </div>
        </header>
        <main className="elo-main">
          {view === "all" && !book && !filtered && (
            <Today {...{ profile, api, rev,layout,update,counts:props.counts }} nav={navigate} />
          )}
          {view !== "agenda" && (
            <div className="elo-heading">
              <h1>{title}</h1>
              {isNotes && <span className="elo-count">{total}</span>}
              {notebook && (
                <button
                  title="Renomear caderno"
                  aria-label="Renomear caderno"
                  onClick={() => openBook(notebook)}
                >
                  <Pencil size={16} />
                </button>
              )}
              {isNotes && (
                <div className="elo-tools">
                  {view!=="recent"&&<label className="elo-order">
                    <ArrowDownWideNarrow size={17} />
                    <span>
                      {sort==="manual"?"Manual":sort === "updated" ? "Mais recentes" : "Título A–Z"}
                    </span>
                    <ChevronDown size={14} />
                    <select
                      aria-label="Ordenar notas"
                      value={sort}
                      onChange={(e) => {setSort(e.target.value);update({manual:e.target.value==="manual"})}}
                    >
                      <option value="updated">Mais recentes</option>
                      <option value="title">Título A–Z</option>
                      <option value="manual">Manual</option>
                    </select>
                  </label>}
                  <div className="elo-switch">
                    <button
                      aria-label="Grade"
                      aria-pressed={!list}
                      onClick={() => setList(false)}
                    >
                      <LayoutGrid size={17} />
                    </button>
                    <button
                      aria-label="Lista"
                      aria-pressed={list}
                      onClick={() => setList(true)}
                    >
                      <List size={18} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {view === "agenda" ? (
            agenda
          ) : view === "inbox" ? (
            inbox
          ) : (
            <>
              <div className="elo-filter" role="group" aria-label="Filtrar notas">
                {view !== "tasks" &&
                  types.map(([id, t]) => (
                    <button
                      key={id}
                      aria-pressed={kind === id}
                      onClick={() => setKind(id)}
                    >
                      {id==="text"?<FileText size={15}/>:id==="checklist"?<ListChecks size={15}/>:id==="chat"?<MessageCircle size={15}/>:<LayoutGrid size={14}/>}
                      {t}
                    </button>
                  ))}
                {(tags.length > 0 || tag) && (
                  <label className="elo-tag-filter" data-chosen={!!tag}>
                    <Tags size={16} />
                    <span>{tag ? "#" + tag : "Etiquetas"}</span>
                    <ChevronDown size={14} />
                    <select
                      aria-label="Filtrar por etiqueta"
                      value={tag}
                      onChange={(e) => filterByTag(e.target.value)}
                    >
                      <option value="">Todas as etiquetas</option>
                      {[...new Set([...tags, tag].filter(Boolean))].map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {organize.trigger}
                {tag && (
                  <button
                    aria-label="Limpar etiqueta"
                    onClick={() => filterByTag("")}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              {organize.toolbar}
              {view==="all" && !filtered && <QuickNote key={destination} drafts={drafts.current}
                destination={destination} create={create} api={api} toast={toast} empty={!notes.length}
                onImport={()=>showModal("import")}/>}
              <div data-density={props.appearance.density} className={"elo-grid" + (list ? " rows" : "")}>
                {notes.map((note) => (
                  <NoteCard organize={organize}
                    key={note.id}
                    {...{ note, tag, menu, setMenu, modify, setEditing, api, toast }}
                    setTag={filterByTag}
                    notebook={state.notebooks.find(
                      (b) => b.id === note.notebook_id,
                    )}
                    nav={navigate}
                  />
                ))}
              </div>
              {!notes.length && (view!=="all" || filtered) && (
                <div className="elo-empty">
                  <NotebookText size={30} />
                  <h2>{empty[0]}</h2>
                  <p>{empty[1]}</p>
                  <button
                    className="secondary"
                    onClick={() =>
                      filtered
                        ? navigate(view, book)
                        : ["all", "tasks", "attachments"].includes(view)
                          ? start(newKind)
                          : navigate("all")
                    }
                  >
                    {filtered
                      ? "Limpar filtros"
                      : view === "tasks"
                        ? "Nova lista"
                        : ["all", "attachments"].includes(view)
                          ? "Nova nota"
                          : "Ver todas as notas"}
                  </button>
                </div>
              )}
              {notes.length < total && (
                <button
                  className="secondary elo-load"
                  disabled={loadingMore}
                  onClick={loadMore}
                >
                  {loadingMore ? "Carregando…" : "Mostrar mais notas"}
                </button>
              )}
            </>
          )}
        </main>
      </section>
    </>
  );
}
