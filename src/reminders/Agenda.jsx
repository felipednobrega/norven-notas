import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock3,
  Bell,
  ChevronDown,
  Pencil,
  CircleCheck,
  Check,
  CheckCheck,
  X,
  Trash2,
  Repeat,
  FileText,
  ArrowRight,
  Loader2,
  AlarmClock,
} from "lucide-react";
import "./agenda.css";
const dayKey = (value) => {
  const d = new Date(value);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};
const localDateTime = (value) => {
  const d = new Date(value);
  return (
    dayKey(d) +
    "T" +
    String(d.getHours()).padStart(2, "0") +
    ":" +
    String(d.getMinutes()).padStart(2, "0")
  );
};
const repeatNames = {
  none: "Não repetir",
  daily: "Todos os dias",
  weekly: "Toda semana",
  monthly: "Todo mês",
};
const hour = (value) =>
  new Date(value).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
const at = (r) => r.occurrence_at ?? r.due_at;
const shortDate = (value) =>
  new Date(value).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "short",
  });
const fullDate = (value) =>
  new Date(value).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
const monthStart = (key) => new Date(key.slice(0, 7) + "-01T12:00");
const dateTitle = (day, today) =>
  day === today
    ? "Hoje, " +
      new Date(day + "T12:00").toLocaleDateString("pt-BR", {
        day: "numeric",
        month: "long",
      })
    : fullDate(day + "T12:00");
function newDraft(day) {
  let d = new Date(day + "T09:00");
  const now = new Date();
  if (day === dayKey(now)) {
    d = new Date(Math.ceil((Date.now() + 600000) / 300000) * 300000);
  }
  return {
    title: "",
    description: "",
    kind: "reminder",
    date: localDateTime(d),
    end: "",
    repeat: "none",
    priority: "normal",
    note_id: "",
    alarm: false,
    steps: [],
    timezone:
      Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Fortaleza",
  };
}
export default function Agenda({
  api,
  Modal,
  isMobile,
  toast,
  revision,
  refresh,
  openNote,
}) {
  const [now, setNow] = useState(Date.now),
    [day, setDay] = useState(() => dayKey(Date.now())),
    [filter, setFilter] = useState("day"),
    [expanded, setExpanded] = useState(false),
    [confirmDelete, setConfirmDelete] = useState(false),
    [pageSize, setPageSize] = useState(20),
    [items, setItems] = useState([]),
    [occurrences, setOccurrences] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [editing, setEditing] = useState(null),
    [draft, setDraft] = useState(null),
    [busy, setBusy] = useState(false),
    [notes, setNotes] = useState([]),
    [showCompleted, setShowCompleted] = useState(false),
    [permission, setPermission] = useState(null),
    [noteSearch, setNoteSearch] = useState("");
  const closeState = useRef({ draft, busy });
  closeState.current = { draft, busy };
  useEffect(() => {
    if (!window.eloDesktop?.onBeforeClose) return;
    return window.eloDesktop.onBeforeClose(async () => {
      if (closeState.current.busy || closeState.current.draft) {
        const message = closeState.current.busy
          ? "Aguarde o lembrete terminar de salvar."
          : "Salve ou cancele o lembrete antes de fechar o Nórven.";
        toast(message);
        throw Error(message);
      }
    });
  }, [toast]);
  const sequence = useRef(0);
  const today = dayKey(now);
  const monthKey = day.slice(0, 7);
  const month = useMemo(() => monthStart(monthKey), [monthKey]);
  const selectFilter = (value) => {
    setFilter(value);
    setPageSize(20);
  };
  const selectDay = (value) => {
    setDay(value);
    selectFilter("day");
  };
  const changeMonth = (delta) => {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1, 12);
    const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(Number(day.slice(-2)), last));
    selectDay(dayKey(next));
  };
  const load = useCallback(async () => {
    const seq = ++sequence.current;
    setLoading(true);
    try {
      const gridFrom = new Date(month.getFullYear(), month.getMonth(), 1);
      gridFrom.setDate(1 - gridFrom.getDay());
      const gridTo = new Date(gridFrom);
      gridTo.setDate(gridTo.getDate() + 42);
      const [result, calendar] = await Promise.all([
        api("/reminders?status=all"),
        api(
          "/reminders?" +
            new URLSearchParams({
              from: gridFrom.getTime(),
              to: gridTo.getTime(),
              status: "all",
            }),
        ),
      ]);
      if (seq === sequence.current) {
        setItems(result.reminders || []);
        setOccurrences(calendar.occurrences || calendar.reminders || []);
        setError("");
      }
    } catch (e) {
      if (seq === sequence.current) setError(e.message);
    } finally {
      if (seq === sequence.current) setLoading(false);
    }
  }, [month, api]);
  useEffect(() => {
    load();
  }, [load, revision]);
  const selectedDate = useRef(null);
  const keyboardNavigation = useRef(false);
  useEffect(() => {
    if (keyboardNavigation.current) {
      selectedDate.current?.focus();
      keyboardNavigation.current = false;
    }
  }, [day]);
  const navigateDates = (event) => {
    if (event.metaKey || event.altKey || event.ctrlKey) return;
    const delta = { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1 }[
      event.key
    ];
    if (!delta && event.key !== "PageUp" && event.key !== "PageDown") return;
    event.preventDefault();
    keyboardNavigation.current = true;
    if (!delta) {
      changeMonth(event.key === "PageUp" ? -1 : 1);
      return;
    }
    const next = new Date(day + "T12:00");
    next.setDate(next.getDate() + delta);
    selectDay(dayKey(next));
  };
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (isMobile)
      import("./native.js")
        .then((m) => m.getReminderPermission())
        .then(setPermission)
        .catch(() => {});
  }, [isMobile]);
  useEffect(() => {
    if (!draft || !expanded) return;
    let cancelled = false;
    const timer = setTimeout(
      () =>
        api("/notes?view=all&q=" + encodeURIComponent(noteSearch))
          .then((result) => {
            if (!cancelled) setNotes(result.notes || []);
          })
          .catch((error) => {
            if (!cancelled) toast(error.message);
          }),
      220,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [!!draft, expanded, noteSearch, api, toast]);
  const byDay = useMemo(() => {
    const map = new Map();
    for (const r of occurrences.filter((r) => showCompleted || !r.completed)) {
      const key = dayKey(r.occurrence_at || r.due_at);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    }
    return map;
  }, [occurrences, showCompleted]);
  const dayItems = (byDay.get(day) || [])
    .slice()
    .sort(
      (a, b) => (a.occurrence_at || a.due_at) - (b.occurrence_at || b.due_at),
    );
  // Upcoming and overdue use actual due items, not previews of later repetitions.
  const pending = useMemo(
    () => items.filter((r) => !r.completed).sort((a, b) => a.due_at - b.due_at),
    [items],
  );
  const upcoming = pending.filter((r) => r.due_at >= now);
  const overdue = pending.filter((r) => r.due_at < now);
  const shown =
    filter === "day" ? dayItems : filter === "upcoming" ? upcoming : overdue;
  const heading =
    filter === "day"
      ? dateTitle(day, today)
      : filter === "upcoming"
        ? "Próximos itens"
        : "Itens atrasados";
  const calendarDays = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const from = new Date(first);
    from.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(from);
      d.setDate(from.getDate() + i);
      return d;
    });
  }, [month]);
  const close = () => {
    if (!busy) {
      if (confirmDelete) {
        setConfirmDelete(false);
        return;
      }
      setDraft(null);
      setEditing(null);
    }
  };
  const open = (reminder) => {
    setExpanded(
      Boolean(
        reminder?.description || reminder?.note_id || reminder?.steps?.length,
      ),
    );
    setConfirmDelete(false);
    setNotes([]);
    setEditing(reminder?.id || null);
    setDraft(
      reminder
        ? {
            ...reminder,
            originalRepeat: reminder.repeat,
            date: localDateTime(reminder.due_at),
            end: reminder.end_at ? localDateTime(reminder.end_at) : "",
            steps: reminder.steps || [],
            note_id: reminder.note_id || "",
          }
        : newDraft(filter === "day" ? day : today),
    );
    setNoteSearch("");
  };
  const mutate = async (path, body = {}, method = "POST") => {
    setBusy(true);
    try {
      await api(path, { method, body: JSON.stringify(body) });
      setNow(Date.now());
      refresh();
      return true;
    } catch (e) {
      toast(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = async (e) => {
    e.preventDefault();
    if (busy || confirmDelete || !draft.title.trim()) return;
    const sameTime = editing && draft.date === localDateTime(draft.due_at);
    const due = sameTime ? draft.due_at : new Date(draft.date).getTime(),
      until =
        draft.kind === "event" && draft.end
          ? draft.end_at && localDateTime(draft.end_at) === draft.end
            ? draft.end_at
            : new Date(draft.end).getTime()
          : null;
    if (!Number.isFinite(due)) {
      toast("Escolha uma data e horário válidos.");
      return;
    }
    if (until !== null && (!Number.isFinite(until) || until <= due)) {
      toast("O término deve ser depois do início.");
      return;
    }
    setBusy(true);
    try {
      await api("/reminders" + (editing ? "/" + editing : ""), {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          title: draft.title.trim(),
          description: draft.description,
          kind: draft.kind,
          // Sending unchanged timing fields resets the anchor for a snoozed series.
          ...(!sameTime && { due_at: due }),
          end_at: until,
          ...(!editing || draft.repeat !== draft.originalRepeat
            ? { repeat: draft.repeat }
            : {}),
          priority: draft.priority,
          note_id: draft.note_id || null,
          alarm: !!draft.alarm,
          steps: draft.steps.filter((s) => s.text.trim()),
          ...(!editing && { timezone: draft.timezone }),
        }),
      });
      setDraft(null);
      setEditing(null);
      setNow(Date.now());
      refresh();
      selectDay(dayKey(due));
      if (draft.completed) setShowCompleted(true);
      toast(
        editing
          ? "Alterações salvas."
          : draft.kind === "event"
            ? "Compromisso criado."
            : "Lembrete criado.",
      );
    } catch (error) {
      toast(error.message);
    } finally {
      setBusy(false);
    }
  };
  const toggleStep = async (r, index) =>
    mutate(
      "/reminders/" + r.id,
      {
        steps: r.steps.map((s, i) =>
          i === index ? { ...s, done: !s.done } : s,
        ),
      },
      "PATCH",
    );
  function card(r, compact = false) {
    return (
      <article
        className={
          "agenda-item " +
          (r.completed ? "completed " : "") +
          (r.priority === "high" ? "priority-high" : "")
        }
        key={r.id + ":" + (r.occurrence_at || r.due_at)}
      >
        <div className="agenda-item-time">
          {compact && (
            <small>
              {dayKey(r.due_at) === today ? "Hoje" : shortDate(r.due_at)}
            </small>
          )}
          <span>{hour(at(r))}</span>
          {r.end_at && (
            <small>
              {hour(
                r.end_at + (r.occurrence_at ? r.occurrence_at - r.due_at : 0),
              )}
            </small>
          )}
        </div>
        <div className="agenda-item-body">
          <div className="agenda-item-kind">
            {r.kind === "event" ? (
              <CalendarDays size={12} />
            ) : (
              <Bell size={12} />
            )}
            <span>{r.kind === "event" ? "Compromisso" : "Lembrete"}</span>
            {r.priority === "high" && <b>Prioridade alta</b>}
            {!r.completed && at(r) < now && filter !== "overdue" && (
              <b className="agenda-late">Atrasado</b>
            )}
            {r.completed && (
              <span className="agenda-done-label">
                <CheckCheck size={12} />
                Concluído
              </span>
            )}
          </div>
          <button
            className="agenda-item-title"
            disabled={busy}
            onClick={() => open(r)}
          >
            {r.title}
          </button>
          {!compact && r.description && <p>{r.description}</p>}
          <div className="agenda-item-meta">
            {r.repeat !== "none" && (
              <span>
                <Repeat size={11} />
                {repeatNames[r.repeat]}
              </span>
            )}
            {r.alarm && (
              <span>
                <AlarmClock size={11} />
                Aviso ativado
              </span>
            )}
            {r.occurrence_at && r.occurrence_at !== r.due_at && (
              <span>Prévia da repetição</span>
            )}
            {compact && r.steps?.length > 0 && (
              <span>
                {r.steps.filter((s) => s.done).length} de {r.steps.length}{" "}
                passos
              </span>
            )}
            {r.note_id && (
              <button
                onClick={async () => {
                  try {
                    openNote(await api("/notes/" + r.note_id));
                  } catch (e) {
                    toast(e.message);
                  }
                }}
              >
                <FileText size={11} />
                Abrir nota
              </button>
            )}
          </div>
          {!compact && r.steps?.length > 0 && (
            <div className="agenda-item-steps">
              {r.steps.map((s, i) => (
                <label key={i}>
                  <input
                    type="checkbox"
                    checked={s.done}
                    disabled={
                      busy ||
                      !!r.completed ||
                      !!(r.occurrence_at && r.occurrence_at !== r.due_at)
                    }
                    onChange={() => toggleStep(r, i)}
                  />
                  <span className={s.done ? "done" : ""}>{s.text}</span>
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="agenda-item-actions">
          {!r.completed &&
            (!r.occurrence_at || r.occurrence_at === r.due_at) && (
              <>
                <button
                  className="agenda-complete"
                  title="Concluir"
                  aria-label={"Concluir " + r.title}
                  disabled={busy}
                  onClick={() =>
                    mutate("/reminders/" + r.id + "/complete", {
                      due_at: r.due_at,
                    })
                  }
                >
                  <Check size={15} />
                  Concluir
                </button>
                <button
                  title="Adiar 10 minutos"
                  aria-label={"Adiar " + r.title + " por 10 minutos"}
                  disabled={busy}
                  onClick={() =>
                    mutate("/reminders/" + r.id + "/snooze", {
                      minutes: 10,
                      due_at: r.due_at,
                    })
                  }
                >
                  <Clock3 size={14} />
                  Adiar 10 min
                </button>
              </>
            )}
          <button
            disabled={busy}
            title="Editar"
            aria-label={"Editar " + r.title}
            onClick={() => open(r)}
          >
            <Pencil size={14} />
            Editar
          </button>
        </div>
      </article>
    );
  }
  return (
    <section className="agenda-page">
      <div className="agenda-heading">
        <h1>Agenda</h1>
        <button className="primary" onClick={() => open()} disabled={busy}>
          <Plus size={18} /> Adicionar
        </button>
      </div>
      <div className="agenda-layout">
        <div className="agenda-aside">
          <section className="calendar-panel" aria-label="Calendário mensal">
            <header>
              <h2 aria-live="polite">
                {month.toLocaleDateString("pt-BR", {
                  month: "long",
                  year: "numeric",
                })}
              </h2>
              <div>
                <button
                  className="calendar-today"
                  onClick={() => selectDay(dayKey(Date.now()))}
                >
                  Hoje
                </button>
                <button
                  aria-label="Mês anterior"
                  onClick={() => changeMonth(-1)}
                >
                  <ChevronLeft size={17} />
                </button>
                <button aria-label="Próximo mês" onClick={() => changeMonth(1)}>
                  <ChevronRight size={17} />
                </button>
              </div>
            </header>
            <div className="calendar-weekdays">
              {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((s) => (
                <span key={s}>{s}</span>
              ))}
            </div>
            <div
              className="calendar-grid"
              role="group"
              aria-label="Use as setas para mudar de dia"
              onKeyDown={navigateDates}
            >
              {calendarDays.map((d) => {
                const key = dayKey(d),
                  rs = byDay.get(key) || [];
                return (
                  <button
                    key={key}
                    tabIndex={key === day ? 0 : -1}
                    ref={key === day ? selectedDate : undefined}
                    className={
                      (key === day ? "selected " : "") +
                      (key === today ? "today " : "") +
                      (d.getMonth() !== month.getMonth() ? "outside" : "")
                    }
                    aria-label={
                      d.toLocaleDateString("pt-BR", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      }) +
                      ", " +
                      rs.length +
                      (rs.length === 1 ? " item" : " itens")
                    }
                    aria-pressed={key === day}
                    aria-current={key === today ? "date" : undefined}
                    onClick={() => selectDay(key)}
                  >
                    <span>{d.getDate()}</span>
                    <div className="calendar-dots">
                      {rs.slice(0, 3).map((r) => (
                        <i
                          className={r.kind === "event" ? "event-dot" : ""}
                          key={r.id + ":" + (r.occurrence_at || r.due_at)}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
            <footer>
              <span>
                <i />
                Lembrete
              </span>
              <span>
                <i className="event-dot" />
                Compromisso
              </span>
              <label>
                <input
                  type="checkbox"
                  checked={showCompleted}
                  onChange={(e) => setShowCompleted(e.target.checked)}
                />
                Ver concluídos
              </label>
            </footer>
          </section>
          <div className="agenda-permission">
            <Bell size={16} />
            <p>
              {isMobile
                ? "Receba lembretes neste aparelho, mesmo sem internet."
                : "Mantenha o Nórven aberto para receber avisos."}
            </p>
            {isMobile && (
              <button
                className="text-btn"
                onClick={async () => {
                  try {
                    const native = await import("./native.js");
                    const result = await native.requestReminderPermission();
                    setPermission(result);
                    const granted =
                      result === "granted" || result?.display === "granted";
                    toast(
                      granted
                        ? "Notificações ativadas neste aparelho."
                        : "Notificações não ativadas. Você ainda pode usar sua agenda.",
                    );
                    if (granted) {
                      await native.syncReminderNotifications(items, {
                        requestPermission: false,
                      });
                    }
                  } catch (e) {
                    toast(e.message);
                  }
                }}
              >
                {permission === "granted" || permission?.display === "granted"
                  ? "Verificar notificações"
                  : "Ativar notificações"}
                <ArrowRight size={12} />
              </button>
            )}
          </div>
        </div>
        <section className="day-panel" aria-label="Itens da agenda">
          <div className="agenda-filter" role="group" aria-label="Exibir itens">
            {[
              ["day", "Dia"],
              ["upcoming", "Próximos"],
              ["overdue", "Atrasados"],
            ].map(([value, label]) => (
              <button
                key={value}
                aria-pressed={filter === value}
                onClick={() => selectFilter(value)}
              >
                {label}
                {value === "overdue" && overdue.length > 0 && (
                  <span>{overdue.length}</span>
                )}
              </button>
            ))}
          </div>
          <div className="day-panel-heading" aria-live="polite">
            <h2>{heading}</h2>
            <span className="day-count">{shown.length}</span>
          </div>
          {error ? (
            <div className="agenda-empty" role="alert">
              <p>{error}</p>
              <button className="text-btn" onClick={load}>
                Tentar novamente
              </button>
            </div>
          ) : loading && !items.length ? (
            <div className="agenda-empty">
              <Loader2 className="spin" size={24} />
              <p>Preparando sua agenda…</p>
            </div>
          ) : shown.length ? (
            <div className="agenda-items">
              {shown.slice(0, pageSize).map((r) => card(r, filter !== "day"))}
              {shown.length > pageSize && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => setPageSize((v) => v + 20)}
                >
                  Mostrar mais <ChevronDown size={15} />
                </button>
              )}
            </div>
          ) : (
            <div className="agenda-empty">
              <span>
                {filter === "overdue" ? (
                  <CircleCheck size={27} />
                ) : (
                  <CalendarDays size={27} />
                )}
              </span>
              <h3>
                {filter === "overdue"
                  ? "Tudo em dia"
                  : filter === "upcoming"
                    ? "Nada agendado ainda"
                    : "Nenhum item neste dia"}
              </h3>
              {filter === "overdue" ? (
                <button className="text-btn" onClick={() => selectDay(today)}>
                  Voltar para hoje <ArrowRight size={15} />
                </button>
              ) : (
                <button
                  className="text-btn"
                  disabled={busy}
                  onClick={() => open()}
                >
                  <Plus size={15} />
                  {filter === "day" ? "Adicionar neste dia" : "Criar para hoje"}
                </button>
              )}
            </div>
          )}
          {filter === "day" &&
            !loading &&
            !error &&
            upcoming.some((r) => dayKey(r.due_at) !== day) && (
              <div className="agenda-next">
                <button type="button" onClick={() => selectFilter("upcoming")}>
                  Próximos <ArrowRight size={15} />
                </button>
                {upcoming
                  .filter((r) => dayKey(r.due_at) !== day)
                  .slice(0, 3)
                  .map((r) => (
                    <button
                      key={r.id}
                      onClick={() => selectDay(dayKey(r.due_at))}
                    >
                      <span>{r.title}</span>
                      <time dateTime={new Date(r.due_at).toISOString()}>
                        {dayKey(r.due_at) === today
                          ? "Hoje"
                          : shortDate(r.due_at)}{" "}
                        · {hour(r.due_at)}
                      </time>
                    </button>
                  ))}
              </div>
            )}
        </section>
      </div>
      {draft && (
        <Modal
          title={
            confirmDelete
              ? "Excluir da agenda?"
              : editing
                ? "Editar na agenda"
                : "Adicionar à agenda"
          }
          close={close}
        >
          {confirmDelete ? (
            <div className="form agenda-form">
              <p className="agenda-delete-warning" role="alert">
                Excluir <strong>{draft.title}</strong>
                {draft.originalRepeat !== "none"
                  ? " e as próximas repetições"
                  : ""}
                ? Essa ação é permanente.
              </p>
              <div className="actions">
                <button className="secondary" disabled={busy} onClick={close}>
                  Cancelar
                </button>
                <button
                  className="primary agenda-confirm-delete"
                  disabled={busy}
                  onClick={async () => {
                    if (await mutate("/reminders/" + editing, {}, "DELETE")) {
                      setDraft(null);
                      setEditing(null);
                      setConfirmDelete(false);
                      toast("Item excluído da agenda.");
                    }
                  }}
                >
                  Excluir
                </button>
              </div>
            </div>
          ) : (
            <form className="form agenda-form" onSubmit={save}>
              <div
                className="agenda-kind-switch"
                role="group"
                aria-label="Tipo de item"
              >
                <button
                  type="button"
                  aria-pressed={draft.kind === "reminder"}
                  onClick={() => setDraft((v) => ({ ...v, kind: "reminder" }))}
                >
                  <Bell size={15} />
                  Lembrete
                </button>
                <button
                  type="button"
                  aria-pressed={draft.kind === "event"}
                  onClick={() => setDraft((v) => ({ ...v, kind: "event" }))}
                >
                  <CalendarDays size={15} />
                  Compromisso
                </button>
              </div>
              {draft.originalRepeat && draft.originalRepeat !== "none" && (
                <p className="agenda-inline-note">
                  <Repeat size={14} /> As alterações valem para toda a série.
                </p>
              )}
              <label>
                Título
                <input
                  autoFocus
                  required
                  maxLength={200}
                  placeholder={
                    draft.kind === "event"
                      ? "Ex.: Reunião de equipe"
                      : "Ex.: Enviar o orçamento"
                  }
                  value={draft.title}
                  onChange={(e) =>
                    setDraft((v) => ({ ...v, title: e.target.value }))
                  }
                />
              </label>
              <div className="agenda-form-row">
                <label>
                  {draft.kind === "event" ? "Início" : "Data e horário"}
                  <input
                    required
                    type="datetime-local"
                    value={draft.date}
                    onChange={(e) =>
                      setDraft((v) => ({ ...v, date: e.target.value }))
                    }
                  />
                </label>
                {draft.kind === "event" && (
                  <label>
                    Término (opcional)
                    <input
                      type="datetime-local"
                      min={draft.date}
                      value={draft.end}
                      onChange={(e) =>
                        setDraft((v) => ({ ...v, end: e.target.value }))
                      }
                    />
                  </label>
                )}
              </div>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={draft.alarm}
                  onChange={(e) =>
                    setDraft((v) => ({ ...v, alarm: e.target.checked }))
                  }
                />
                <span>
                  Avisar no horário
                  <small className="muted">
                    O som segue o ajuste do aparelho.
                  </small>
                </span>
              </label>
              {draft.alarm && (
                <p className="fine">
                  Fuso: {draft.timezone}.{" "}
                  {isMobile
                    ? "A entrega da notificação depende das permissões e da economia de bateria do sistema."
                    : "Mantenha o Nórven aberto para receber o aviso."}
                </p>
              )}
              <div className="agenda-form-row">
                <label>
                  Repetir
                  <select
                    value={draft.repeat}
                    onChange={(e) =>
                      setDraft((v) => ({ ...v, repeat: e.target.value }))
                    }
                  >
                    {Object.entries(repeatNames).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Prioridade
                  <select
                    value={draft.priority}
                    onChange={(e) =>
                      setDraft((v) => ({ ...v, priority: e.target.value }))
                    }
                  >
                    <option value="normal">Normal</option>
                    <option value="high">Alta</option>
                  </select>
                </label>
              </div>
              <button
                className="agenda-expand"
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
              >
                Descrição, nota e passos <ChevronDown size={16} />
              </button>
              {expanded && (
                <div className="agenda-options">
                  <label>
                    Detalhes (opcional)
                    <textarea
                      maxLength={4000}
                      rows={3}
                      placeholder="Um detalhe que vai ajudar depois…"
                      value={draft.description}
                      onChange={(e) =>
                        setDraft((v) => ({ ...v, description: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    Vincular a uma nota
                    <input
                      aria-label="Buscar nota para vincular"
                      placeholder="Buscar uma nota pelo título ou conteúdo…"
                      value={noteSearch}
                      onChange={(e) => setNoteSearch(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Nota vinculada"
                    value={draft.note_id || ""}
                    onChange={(e) =>
                      setDraft((v) => ({ ...v, note_id: e.target.value }))
                    }
                  >
                    <option value="">Sem nota vinculada</option>
                    {draft.note_id &&
                      !notes.some((n) => n.id === draft.note_id) && (
                        <option value={draft.note_id}>Nota vinculada</option>
                      )}
                    {notes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title}
                      </option>
                    ))}
                  </select>
                  <div className="agenda-form-steps">
                    {draft.steps.length > 0 && <span>Passos</span>}
                    {draft.steps.map((s, i) => (
                      <div key={i}>
                        <input
                          aria-label={"Concluir passo " + (i + 1)}
                          type="checkbox"
                          checked={s.done}
                          onChange={() =>
                            setDraft((v) => ({
                              ...v,
                              steps: v.steps.map((x, j) =>
                                j === i ? { ...x, done: !x.done } : x,
                              ),
                            }))
                          }
                        />
                        <input
                          aria-label={"Passo " + (i + 1)}
                          maxLength={200}
                          value={s.text}
                          placeholder="Uma pequena ação…"
                          onChange={(e) =>
                            setDraft((v) => ({
                              ...v,
                              steps: v.steps.map((x, j) =>
                                j === i ? { ...x, text: e.target.value } : x,
                              ),
                            }))
                          }
                        />
                        <button
                          type="button"
                          aria-label={"Remover passo " + (i + 1)}
                          onClick={() =>
                            setDraft((v) => ({
                              ...v,
                              steps: v.steps.filter((_, j) => j !== i),
                            }))
                          }
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    <button
                      className="text-btn"
                      type="button"
                      disabled={draft.steps.length >= 20}
                      onClick={() =>
                        setDraft((v) => ({
                          ...v,
                          steps: [...v.steps, { text: "", done: false }],
                        }))
                      }
                    >
                      <Plus size={14} />
                      Adicionar passo
                    </button>
                  </div>
                </div>
              )}
              <div className="actions">
                {editing && (
                  <button
                    type="button"
                    className="agenda-remove"
                    disabled={busy}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={15} />
                    Excluir
                  </button>
                )}
                <button
                  className="secondary"
                  type="button"
                  disabled={busy}
                  onClick={close}
                >
                  Cancelar
                </button>
                <button
                  className="primary"
                  disabled={busy || !draft.title.trim()}
                >
                  {busy ? (
                    <Loader2 className="spin" size={15} />
                  ) : (
                    <Check size={15} />
                  )}
                  Salvar
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </section>
  );
}
