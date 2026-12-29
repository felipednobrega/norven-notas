import React, { useState } from "react";
import {
  BookOpen,
  CheckCheck,
  ChevronDown,
  CircleCheck,
  FileUp,
  ListFilter,
  MessageCircle,
  SearchX,
  X,
} from "lucide-react";
import "./inbox.css";

const MAX_SELECTION = 500;

function ImportProgress({ job }) {
  if (!job) return null;
  return (
    <div className="ei-job" role="status">
      <strong>
        {job.status === "running"
          ? job.current
            ? "Importando " + job.current + "…"
            : "Importando mensagens…"
          : job.status === "partial"
            ? "Importação com avisos"
            : "Importação concluída"}
      </strong>
      <span>
        {job.added === 1 ? "1 nova mensagem" : job.added + " novas mensagens"} ·{" "}
        {job.completed}/{job.total} {job.total === 1 ? "grupo" : "grupos"}
      </span>
      {job.errors?.length > 0 && (
        <details>
          <summary>Ver avisos ({job.errors.length})</summary>
          {job.errors.map((error, index) => (
            <p key={index}>{error}</p>
          ))}
        </details>
      )}
    </div>
  );
}

export default function Inbox({
  Message,
  api,
  post,
  messages,
  setMessages,
  messageTotal,
  selected,
  setSelected,
  chat,
  setChat,
  pending,
  setPending,
  saveDialog,
  setModal,
  state,
  connected,
  query,
  setQ,
  toast,
  refresh,
  view,
}) {
  const [reviewing, setReviewing] = useState(false);
  const [loading, setLoading] = useState(false);
  const groups = new Map(
    (state.chats || []).map((group) => [group.id, group.name]),
  );
  if (chat && !groups.has(chat)) groups.set(chat, "Grupo selecionado");

  const marked = new Set(selected);
  const selectable = messages.slice(0, MAX_SELECTION);
  const allMarked =
    selectable.length > 0 && selectable.every((m) => marked.has(m.id));
  const filtered = Boolean(query || chat);
  const empty = !messages.length;
  const caughtUp =
    empty &&
    !filtered &&
    pending &&
    !state.pending &&
    (connected || groups.size > 0);
  const EmptyIcon = filtered ? SearchX : caughtUp ? CircleCheck : MessageCircle;

  function showPending(next) {
    if (next === pending) return;
    setSelected([]);
    setPending(next);
  }

  function clearFilters() {
    setSelected([]);
    setChat("");
    setQ("");
  }

  function toggleOne(id) {
    if (reviewing) return;
    if (!marked.has(id) && marked.size >= MAX_SELECTION) {
      toast("Selecione até 500 mensagens por vez.");
      return;
    }
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function review() {
    if (reviewing || !pending || !selected.length) return;
    setReviewing(true);
    try {
      await post("/messages/dismiss", { ids: selected });
      setSelected((prev) => prev.filter((id) => !marked.has(id)));
      refresh();
      toast(
        selected.length === 1
          ? "Mensagem revisada. Encontre-a em Todas."
          : selected.length + " mensagens revisadas. Veja em Todas.",
      );
    } catch (error) {
      toast(error.message);
    } finally {
      setReviewing(false);
    }
  }

  async function loadMore() {
    const last = messages.at(-1);
    if (loading || !last) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        pending: String(pending),
        before: last.sent_at,
        beforeId: last.id,
        ...(chat ? { chat } : {}),
        ...(view === "inbox" && query ? { q: query } : {}),
      });
      const page = await api("/messages?" + params);
      // If a refresh or a different filter replaced the list, this cursor is stale.
      setMessages((prev) =>
        prev === messages ? [...prev, ...page.messages] : prev,
      );
    } catch (error) {
      toast(error.message);
    } finally {
      setLoading(false);
    }
  }

  const sources = (
    <div className="ei-sources">
      <button className="ei-button" onClick={() => setModal("importChat")}>
        <FileUp size={16} /> Importar .txt
      </button>
      {import.meta.env.MODE !== "web" && <button className="ei-button ei-main" onClick={() => setModal("connect")}>
        <MessageCircle size={16} />{" "}
        {connected ? "Gerenciar WhatsApp" : "Conectar WhatsApp"}
      </button>}
    </div>
  );

  return (
    <section className="elo-inbox" aria-label="Mensagens do WhatsApp">
      <div className="ei-filters">
        <div className="ei-tabs" role="group" aria-label="Exibir mensagens">
          <button aria-pressed={pending} onClick={() => showPending(true)}>
            Pendentes <span>{state.pending}</span>
          </button>
          <button aria-pressed={!pending} onClick={() => showPending(false)}>
            Todas
          </button>
        </div>
        <label className="ei-group">
          <ListFilter size={16} />
          <select
            aria-label="Filtrar grupo"
            value={chat}
            onChange={(event) => {
              setSelected([]);
              setChat(event.target.value);
            }}
          >
            <option value="">Todos os grupos</option>
            {Array.from(groups, ([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
        {(!empty || filtered) && sources}
      </div>
      <ImportProgress job={state.whatsapp?.job} />
      {empty ? (
        <div className="ei-empty">
          <div className="ei-icon">
            <EmptyIcon size={30} strokeWidth={1.7} />
          </div>
          <h3>
            {filtered
              ? "Nenhuma mensagem encontrada"
              : caughtUp
                ? "Tudo em dia"
                : "Traga suas conversas para o Nórven"}
          </h3>
          <p>
            {filtered
              ? "Tente outra palavra ou retire o filtro de grupo."
              : caughtUp
                ? "Não há mensagens pendentes. Em Todas, você pode consultar as que já revisou ou guardou em notas."
                : import.meta.env.MODE === "web" ? "Importe uma conversa em .txt e selecione as mensagens que quer guardar em uma nota." : "Escolha os grupos do WhatsApp ou importe uma conversa em .txt. Depois, selecione as mensagens que quer guardar em uma nota."}
          </p>
          {filtered ? (
            <button className="ei-button" onClick={clearFilters}>
              Limpar filtros
            </button>
          ) : (
            <>
              {caughtUp && (
                <button className="ei-link" onClick={() => showPending(false)}>
                  Ver todas as mensagens
                </button>
              )}
              {sources}
            </>
          )}
        </div>
      ) : (
        <>
          <div
            className={"ei-selection" + (selected.length ? " ei-active" : "")}
          >
            <label>
              <input
                type="checkbox"
                aria-label={
                  messages.length > MAX_SELECTION
                    ? "Selecionar as primeiras 500 mensagens"
                    : "Selecionar mensagens exibidas"
                }
                checked={allMarked}
                ref={(input) => {
                  if (input)
                    input.indeterminate = selected.length > 0 && !allMarked;
                }}
                disabled={reviewing}
                onChange={() =>
                  setSelected(allMarked ? [] : selectable.map((m) => m.id))
                }
              />
              <span aria-live="polite">
                {selected.length
                  ? selected.length === 1
                    ? "1 selecionada"
                    : selected.length + " selecionadas"
                  : messageTotal === 1
                    ? "1 mensagem"
                    : messages.length < messageTotal
                      ? messages.length + " de " + messageTotal + " mensagens"
                      : messageTotal + " mensagens"}
              </span>
            </label>
            {selected.length > 0 && (
              <>
                <button
                  className="ei-clear"
                  aria-label="Limpar seleção"
                  disabled={reviewing}
                  onClick={() => setSelected([])}
                >
                  <X size={17} />
                </button>
                <div className="ei-actions">
                  {pending && (
                    <button
                      className="ei-button"
                      disabled={reviewing}
                      onClick={review}
                    >
                      <CheckCheck size={16} />
                      {reviewing
                        ? "Revisando…"
                        : selected.length === 1
                          ? "Marcar como revisada"
                          : "Marcar como revisadas"}
                    </button>
                  )}
                  <button
                    className="ei-button ei-main"
                    disabled={reviewing}
                    onClick={() => saveDialog(selected)}
                  >
                    <BookOpen size={16} />
                    Guardar em nota
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="ei-list">
            {messages.map((m) => (
              <div
                className={"ei-item" + (marked.has(m.id) ? " ei-marked" : "")}
                key={m.id}
              >
                <Message
                  m={m}
                  selected={marked.has(m.id)}
                  toggle={() => toggleOne(m.id)}
                />
                <div className="ei-row-actions">
                  {Boolean(m.saved) && (
                    <span>
                      <CircleCheck size={14} />
                      Em nota
                    </span>
                  )}
                  {!selected.length && (
                    <button
                      className="ei-link"
                      onClick={() => saveDialog([m.id])}
                    >
                      <BookOpen size={15} />
                      {m.saved ? "Guardar em outra nota" : "Guardar em nota"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {messages.length < messageTotal && (
            <button
              className="ei-button ei-more"
              disabled={loading}
              onClick={loadMore}
            >
              <ChevronDown size={16} />
              {loading ? "Carregando…" : "Carregar mais"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
