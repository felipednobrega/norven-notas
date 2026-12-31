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
  CircleHelp,
  Settings2,
  Plus,
  X,
  Search,
  Menu,
  ChevronDown,
  ChevronRight,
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
import { Avatar } from "./profile/ProfileSettings.jsx";
import { Brand, ThemeToggle } from "./Appearance.jsx";
import "./library.css";

const sections = [
  ["all", "Todas as notas", NotebookText],
  ["favorites", "Favoritas", Star],
  ["tasks", "Tarefas", ListChecks],
  ["agenda", "Agenda", CalendarDays],
  ["attachments", "Anexos", Paperclip],
  ["inbox", "WhatsApp", MessageCircle],
];
const types = [
  ["", "Todas"],
  ["text", "Texto"],
  ["checklist", "Listas"],
  ["chat", "WhatsApp"],
];
const notebookColors = {
  purple: "#526eaa",
  blue: "#2577c9",
  green: "#148680",
  amber: "#3f85a1",
  slate: "#596e86",
};
const emptyViews = {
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
function Sidebar({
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
  const tree=React.useMemo(()=>bookTree(state.notebooks),[state.notebooks])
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
      <Icon size={19} />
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
      <aside ref={panel} id="library-menu" aria-label="Menu principal"
        className={"elo-sidebar" + (drawer ? " opened" : "")}
        onTouchStart={e=>{touch.current=e.touches.length===1?e.touches[0]:null}}
        onTouchCancel={()=>{touch.current=null}}
        onTouchEnd={e=>{
          const from=touch.current,to=e.changedTouches[0];
          touch.current=null;
          if(drawer && from && from.clientX-to.clientX>72 && Math.abs(from.clientY-to.clientY)<40)setDrawer(false);
        }}>
        <div className="elo-brandbox">
          <Brand />
          <button
            className="elo-mobile"
            aria-label="Fechar menu"
            onClick={() => setDrawer(false)}
          >
            <X />
          </button>
        </div>
        <nav aria-label="Biblioteca" className="elo-nav">
          <h2>Meu espaço</h2>
          {sections.map(link)}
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
              key={b.id}
              aria-current={book === b.id ? "page" : undefined}
              onClick={() => nav("all", b.id)}
              style={b.depth?{paddingLeft:13+Math.min(4,b.depth)*13}:undefined}
              title={b.name}
            >
              <Notebook
                size={18}
                color={bookColor(b)}
                fill={bookColor(b) + "18"}
              />
              <span>{b.name}</span>
              <small>{b.count}</small>
            </button>
          ))}
          <div className="elo-line" />
          {link(["archived", "Arquivadas", Archive])}
          {link(["trash", "Lixeira", Trash2])}
          <div className="elo-spacer" />
          <button onClick={() => settings("files")}>
            <HardDrive size={19} />
            Arquivos e backup
          </button>
          <button onClick={settings}>
            <Settings2 size={19} />
            Configurações
          </button>
          <button onClick={() => showModal("help")}>
            <CircleHelp size={19} />
            Ajuda
          </button>
        </nav>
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
            <small>{profile.email || "Espaço pessoal"}</small>
          </span>
          <ChevronRight size={16} />
        </button>
      </aside>
    </>
  );
}

function Today({ profile, nav, api, rev }) {
  const [reminders, setReminders] = useState(null);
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
  const hour = now.getHours();
  const name = profile.nickname || profile.name?.split(" ")[0];
  const greeting =
    hour < 5 || hour >= 18 ? "Boa noite" : hour < 12 ? "Bom dia" : "Boa tarde";
  return (
    <section className="elo-today" aria-label="Resumo de hoje">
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
      </button>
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
  note: n,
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
    <article
      className={"elo-card tone-" + n.color + (active ? " with-menu" : "")}
    >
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
      <div className="elo-tags">
        {n.tags.slice(0, 3).map((t) => (
          <span key={t}>#{t}</span>
        ))}
        {n.tags.length > 3 && <span>+{n.tags.length - 3}</span>}
      </div>
      <footer>
        <Clock3 size={13} />
        <time>{noteDate(n.updated_at)}</time>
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
  const [menu, setMenu] = useState("");
  const [drawer, setDrawer] = useState(false);
  const drafts=useRef(new Map());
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
      <Sidebar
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
              </div>
            )}
          </div>
        </header>
        <main className="elo-main">
          {view === "all" && !book && !filtered && (
            <Today {...{ profile, api, rev }} nav={navigate} />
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
                  <label className="elo-order">
                    <ArrowDownWideNarrow size={17} />
                    <span>
                      {sort === "updated" ? "Mais recentes" : "Título A–Z"}
                    </span>
                    <ChevronDown size={14} />
                    <select
                      aria-label="Ordenar notas"
                      value={sort}
                      onChange={(e) => setSort(e.target.value)}
                    >
                      <option value="updated">Mais recentes</option>
                      <option value="title">Título A–Z</option>
                    </select>
                  </label>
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
              <div className="elo-filter">
                {view !== "tasks" &&
                  types.map(([id, t]) => (
                    <button
                      key={id}
                      aria-pressed={kind === id}
                      onClick={() => setKind(id)}
                    >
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
                      onChange={(e) => setTag(e.target.value)}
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
                {tag && (
                  <button
                    aria-label="Limpar etiqueta"
                    onClick={() => setTag("")}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              {view==="all" && !filtered && <QuickNote key={destination} drafts={drafts.current}
                destination={destination} create={create} api={api} toast={toast} empty={!notes.length}
                onImport={()=>showModal("import")}/>}
              <div data-density={props.appearance.density} className={"elo-grid" + (list ? " rows" : "")}>
                {notes.map((note) => (
                  <NoteCard
                    key={note.id}
                    {...{ note, menu, setMenu, modify, setEditing, api, toast }}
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
