// Controles compartilhados. O modal cuida do teclado e foco; a mídia resolve caminhos por plataforma.
import React, { useState, useEffect, useRef, useLayoutEffect } from "react";
import { FileText, ArrowUpRight, X, Download, Paperclip } from "lucide-react";
import { isMobile, web, embedded, mobileStorage, api } from "./localApi.js";

const date = (t) =>
    new Date(t).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }),
  time = (t) =>
    new Date(t).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
function Btn({ icon: I, label, onClick, pressed }) {
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <I size={18} fill={pressed ? "currentColor" : "none"} />
    </button>
  );
}
function Modal({ title, children, close, wide, side, className="" }) {
  const ref = useRef(),
    closeRef = useRef(close);
  closeRef.current = close;
  // On mobile the keyboard may shrink only the visual viewport, not the CSS viewport.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !window.matchMedia("(pointer: coarse)").matches) return;
    const overlay = ref.current.parentElement;
    function sync() {
      if (viewport.scale !== 1) return;
      overlay.style.setProperty("--visible-height", viewport.height + "px");
      overlay.style.setProperty("--visible-top", viewport.offsetTop + "px");
      overlay.classList.toggle("compact-viewport", viewport.height <= 520);
    }
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    };
  }, []);
  useEffect(() => {
    let old = document.activeElement;
    const focus =
      ref.current?.querySelector(".settings-sections [aria-pressed=true]") ||
      ref.current?.querySelector(".editor-title") ||
      ref.current?.querySelector(
        "input:not([hidden]):not([type=file]):not([type=checkbox]),textarea,select",
      ) ||
      ref.current?.querySelector("button");
    focus?.focus();
    if (
      focus?.classList.contains("editor-title") &&
      focus.value === "Nota sem título"
    )
      focus.select();
    const k = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
      if (e.key === "Tab") {
        let a = [
          ...ref.current.querySelectorAll(
            "button:not(:disabled),input:not([hidden]):not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]",
          ),
        ].filter((el) => el.getClientRects().length);
        if (e.shiftKey && document.activeElement === a[0]) {
          e.preventDefault();
          a.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === a.at(-1)) {
          e.preventDefault();
          a[0]?.focus();
        }
      }
    };
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("keydown", k);
      old?.focus();
    };
  }, []);
  return (
    <div className="overlay">
      <section
        className={"modal "+className+" " + (wide ? "wide" : "")+(side?" nv-split":"")}
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <Btn icon={X} label="Fechar" onClick={close} />
        </header>
        {side}
        {children}
      </section>
    </div>
  );
}
function AudioPlayer({url,name}){
  const [speed,setSpeed]=useState(1)
  const [failed,setFailed]=useState(false)
  const player=useRef(null)
  return <div className="nv-audio">
    <audio controls preload="none" ref={player} src={url} aria-label={name||"Áudio"}
      onPlay={e=>{
        document.querySelectorAll("audio").forEach(other=>{if(other!==e.currentTarget&&!other.paused)other.pause()})
        e.currentTarget.playbackRate=speed
      }}
      onError={()=>setFailed(true)} onLoadedMetadata={()=>setFailed(false)}/>
    <button type="button" aria-label={"Velocidade de reprodução, "+String(speed).replace(".",",")+" vezes"} title="Alterar velocidade" onClick={()=>{
      const next=speed===1?1.5:speed===1.5?2:1
      player.current.playbackRate=next
      setSpeed(next)
    }}>{String(speed).replace(".",",")}×</button>
    {failed&&<small role="alert">Não foi possível reproduzir. Use o link abaixo para abrir o arquivo.</small>}
  </div>
}

function Media({ id, name, mime }) {
  const [url, setUrl] = useState(embedded ? "" : "/api/media/" + id),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const resolve = () =>
      mobileStorage()
        .then((m) => m.mobileMediaUrl(id))
        .then((u) => {
          if (active) {
            setUrl(u || "");
            setError(
              u
                ? ""
                : "Anexo não baixado neste aparelho. Sincronize para baixar.",
            );
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    if (embedded) {
      resolve();
      window.addEventListener("elo-data-changed", resolve);
    }
    return () => {
      active = false;
      window.removeEventListener("elo-data-changed", resolve);
    };
  }, [id]);
  const share = async (e) => {
    if (!isMobile) return;
    e.preventDefault();
    try {
      await (await import("./mobile/export.js")).shareMobileMedia(id, name);
    } catch (error) {
      setError(error.message);
    }
  };
  return (
    <div className="media" data-attachment={name}>
      {url ? (
        mime?.startsWith("image/") ? (
          <img loading="lazy" src={url} alt={name} />
        ) : mime?.startsWith("audio/") ? (
          <AudioPlayer key={url} url={url} name={name}/>
        ) : mime?.startsWith("video/") ? (
          <video controls preload="metadata" src={url} />
        ) : (
          <FileText size={22} />
        )
      ) : (
        <span className="muted">{error || "Abrindo anexo local…"}</span>
      )}
      <a
        href={url + (embedded ? "" : "?download=1")}
        onClick={share}
        download={web ? name || "Anexo" : !isMobile}
      >
        {name || "Anexo"}
        {isMobile ? <ArrowUpRight size={13} /> : <Download size={13} />}
      </a>
      {error && url && <p className="error-text">{error}</p>}
    </div>
  );
}
function Message({ m, selected, toggle }) {
  return (
    <article className={"message " + (selected ? "selected" : "")}>
      <div className="message-top">
        <label>
          {toggle && (
            <input
              type="checkbox"
              aria-label={
                "Selecionar mensagem de " + (m.sender || "participante")
              }
              checked={selected}
              onChange={toggle}
            />
          )}
          <span className="sender-avatar">{m.sender?.[0]}</span>
          <strong>{m.sender}</strong>
        </label>
        <small>{time(m.sent_at)}</small>
      </div>
      <small className="muted">
        {m.chat_name ? m.chat_name + " · " : ""}
        {date(m.sent_at)}
      </small>
      <p>{m.body}</p>
      {m.media_path ? (
        <Media id={m.media_path} name={m.media_name} mime={m.media_mime} />
      ) : (
        m.type &&
        m.type !== "chat" && (
          <span className="muted">
            <Paperclip size={13} /> {m.type} · arquivo não baixado
          </span>
        )
      )}
    </article>
  );
}
// Existing color keys are shared by desktop, mobile and older backups.
const paletteNames = {
  white: "Neutro",
  purple: "Destaque",
  green: "Médio",
  blue: "Suave",
  slate: "Grafite",
  peach: "Aço",
  yellow: "Neve",
  landscape: "Paisagem",
};

export { Btn,Modal,Media,Message,paletteNames };
