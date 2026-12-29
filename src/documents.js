// A note can contain more messages than are loaded in the editor.
export async function readCompleteNote(api, id) {
  const path = "/notes/" + encodeURIComponent(id);
  const note = await api(path);
  const pages = [note.messages || []];
  let count = pages[0].length;
  while (count < note.total_messages) {
    const first = pages.at(-1)[0];
    if (!first)
      throw Error("Não foi possível reunir toda a conversa. Tente novamente.");
    const params = new URLSearchParams({
      before: first.sent_at,
      before_id: first.id,
    });
    const { messages } = await api(path + "?" + params);
    if (!messages.length || messages.at(-1).id === first.id) {
      throw Error("A conversa mudou durante a exportação. Tente novamente.");
    }
    pages.push(messages);
    count += messages.length;
  }
  return { ...note, messages: pages.reverse().flat() };
}

export function fileName(title, extension) {
  const name = String(title || "")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
    .trim();
  // Limit bytes too, as the file system may use a 255-byte component limit.
  const encoder = new TextEncoder();
  let safe = "";
  for (const char of name) {
    if (encoder.encode(safe + char).length > 180) break;
    safe += char;
  }
  safe = safe.replace(/[. ]+$/, "") || "Nota Nórven";
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(safe))
    safe = "_" + safe;
  return safe + "." + extension;
}

export function downloadFile(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function markdown(note) {
  let body =
    note.kind === "checklist"
      ? JSON.parse(note.content || "[]")
          .map(
            (item) =>
              "- [" +
              (item.done ? "x" : " ") +
              "] " +
              item.text.replaceAll("\n", "\n    "),
          )
          .join("\n")
      : note.kind === "chat"
        ? ""
        : note.content;
  for (const message of note.messages || []) {
    body +=
      "\n\n**" +
      message.sender +
      "** · " +
      new Date(message.sent_at).toLocaleString("pt-BR") +
      "\n\n" +
      message.body +
      (message.media_name ? "\n[Anexo: " + message.media_name + "]" : "");
  }
  // Keep the readable document separate from optional round-trip metadata.
  const meta = encodeURIComponent(
    JSON.stringify({ kind: note.kind, tags: note.tags }),
  ).replaceAll("-", "%2D");
  return (
    "# " +
    note.title +
    "\n\n" +
    body +
    "\n\n" +
    note.tags.map((t) => "#" + t).join(" ") +
    "\n<!-- norven-v1 " +
    meta +
    " -->\n"
  );
}

export function parseNoteFile(name, text) {
  if (!/\.(txt|md)$/i.test(name) || /\x00/.test(text))
    throw Error("Escolha uma nota de texto .txt ou .md.");
  const note = {
    title: name.replace(/\.(txt|md)$/i, "").slice(0, 200),
    content: text.replace(/^\uFEFF/, ""),
  };
  if (!/\.md$/i.test(name)) return note;
  let body = note.content.replace(/\r\n/g, "\n");
  const heading = /^# ([^\n]{1,200})\n(?:\n)?/.exec(body);
  if (heading) {
    note.title = heading[1];
    body = body.slice(heading[0].length);
  }
  const trailer = /\n<!-- norven-v1 (\S{1,15000}) -->\n?$/.exec(body);
  let kind;
  if (trailer) {
    try {
      const data = JSON.parse(decodeURIComponent(trailer[1]));
      if (
        Array.isArray(data.tags) &&
        data.tags.length <= 20 &&
        data.tags.every((t) => typeof t === "string" && t.length <= 40)
      ) {
        const suffix =
          "\n\n" + data.tags.map((t) => "#" + t).join(" ") + trailer[0];
        if (body.endsWith(suffix)) {
          note.tags = data.tags;
          kind = data.kind;
          body = body.slice(0, -suffix.length);
        }
      }
    } catch {
      /* Edited Markdown remains readable plain text. */
    }
  }
  const rows = body.replace(/\n$/, "").split("\n");
  const items = [];
  let checklist = kind === "checklist" || !kind;
  for (const row of rows) {
    const item = /^- \[([ xX])\] (.*)$/.exec(row);
    if (item) items.push({ text: item[2], done: item[1] !== " " });
    else if (row.startsWith("    ") && items.length)
      items.at(-1).text += "\n" + row.slice(4);
    else if (body || kind !== "checklist") {
      checklist = false;
      break;
    }
  }
  if (
    checklist &&
    items.length <= 10000 &&
    items.every((i) => i.text.length <= 10000)
  ) {
    note.kind = "checklist";
    note.content = JSON.stringify(items);
  } else note.content = body;
  if (note.content.length > 1000000)
    throw Error("Esta nota ultrapassa o limite de 1 milhão de caracteres.");
  return note;
}
