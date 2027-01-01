import { jsPDF } from "jspdf";
import sky from "./night.svg?url";

const ink = "#202020", muted = "#606060", line = "#dedede";
const left = 20,
  right = 190,
  width = right - left;
const date = (time) =>
  new Date(time).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
const clock = (time) =>
  new Date(time).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });

async function picture(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

// Use the same local artwork as the library. All note text stays separate.
async function masthead(tint) {
  const canvas = document.createElement("canvas");
  canvas.width = 2052;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, 2052, 360);
  try {
    const [landscape, logo] = await Promise.all([
      picture(sky),
      picture("./norven.svg"),
    ]);
    ctx.globalCompositeOperation = "luminosity";
    ctx.drawImage(landscape, 0, 0, 2052, 360);
    ctx.globalCompositeOperation = "source-over";
    const shade = ctx.createLinearGradient(0, 0, 1390, 0);
    shade.addColorStop(0, tint);
    shade.addColorStop(0.45, tint+"ed");
    shade.addColorStop(1, tint+"00");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1390, 360);
    ctx.globalCompositeOperation = "luminosity";
    ctx.drawImage(logo, 190, 126, 108, 108);
  } catch {
    /* Keep the solid header when an image decoder is unavailable. */
  }
  return canvas.toDataURL("image/jpeg", 0.95);
}

async function attachmentImage(item, getMedia) {
  if (
    !/^image\/(jpeg|png|gif|webp|avif|heic)$/.test(item.mime) ||
    item.size > 20 * 1024 ** 2
  )
    return;
  const url = await getMedia(item.id);
  if (!url) return;
  const result = await fetch(url);
  if (!result.ok) return;
  const blob = await result.blob();
  if (blob.size > 20 * 1024 ** 2) return;
  const local = URL.createObjectURL(blob);
  try {
    const image = await picture(local);
    const scale = Math.min(
      1,
      1800 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const ratio = Math.min(0.265, width / canvas.width, 155 / canvas.height);
    return {
      data: canvas.toDataURL("image/jpeg", 0.9),
      w: canvas.width * ratio,
      h: canvas.height * ratio,
    };
  } finally {
    URL.revokeObjectURL(local);
  }
}

export async function notePdf(note, book, getMedia) {
  // O papel é branco mesmo no modo escuro. Use a cor de texto da paleta clara.
  const {palette} = document.documentElement.dataset;
  const accent = palette === "blue" ? "#1555b2" : palette === "lilac" ? "#634c99" : "#795900";
  const tint = palette === "blue" ? "#102d49" : palette === "lilac" ? "#41385e" : "#423925";
  const pdf = new jsPDF({
    unit: "mm",
    format: "a4",
    compress: true,
    putOnlyUsedFonts: true,
  });
  pdf.setProperties({
    title: note.title,
    creator: "Nórven",
    subject: book || "Notas",
  });
  const type =
    { checklist: "LISTA DE TAREFAS", text: "NOTA", chat: "CONVERSA" }[
      note.kind
    ] || "NOTA";
  const font = (size, color, bold) =>
    pdf
      .setFont("helvetica", bold ? "bold" : "normal")
      .setFontSize(size)
      .setTextColor(color);
  const rule = (y) =>
    pdf.setDrawColor(line).setLineWidth(0.25).line(left, y, right, y);
  pdf.addImage(await masthead(tint), "JPEG", 0, 0, 210, 36.84);
  font(19, "#ffffff", true).text("Nórven", 34, 20.8);
  let y = 50;
  function fit(height) {
    if (y + height <= 274) return;
    pdf.addPage();
    font(11, ink, true).text("Nórven", left, 17);
    font(8, accent, true).text(type, right, 17, { align: "right" });
    rule(22);
    y = 32;
  }

  // Native text for searchable Western script, shaped raster runs for other scripts.
  const unicode = /[^\x20-\xff€–—‘’“”…•]/u;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const segmenter =
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
  function write(
    value,
    {
      size = 11.5,
      color = ink,
      bold = false,
      x = left,
      max = right - x,
      leading = size * 0.55,
      first,
    } = {},
  ) {
    let initial = true;
    const draw = (text, shaped = false) => {
      fit(leading);
      if (initial) first?.(y);
      initial = false;
      if (text && !shaped)
        font(size, color, bold).text(text, x, y + size * 0.35);
      if (text && shaped) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillText(text, 0, size * 4.2);
        pdf.addImage(canvas.toDataURL(), "PNG", x, y, max, canvas.height / 12);
      }
      y += leading;
    };
    const clean = String(value ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/\t/g, "    ")
      .replace(/[\x00-\x09\x0b-\x1f]/g, "");
    for (const paragraph of clean.split("\n")) {
      if (!unicode.test(paragraph)) {
        font(size, color, bold);
        for (const row of pdf.splitTextToSize(paragraph, max - 0.6)) draw(row);
        continue;
      }
      canvas.width = Math.round(max * 12);
      canvas.height = Math.ceil(leading * 12);
      ctx.font =
        (bold ? "bold " : "") + size * 4.15 + "px system-ui,sans-serif";
      ctx.fillStyle = color;
      const parts = segmenter ? segmenter.segment(paragraph) : paragraph;
      let text = "",
        measured = 0;
      for (const part of parts) {
        const char = part.segment ?? part;
        const w = ctx.measureText(char).width;
        if (text && measured + w > canvas.width - 4) {
          draw(text, true);
          text = "";
          measured = 0;
        }
        text += char;
        measured += w;
      }
      draw(text, true);
    }
  }
  write(type + "   /   " + (book || "Nórven").toLocaleUpperCase("pt-BR"), {
    size: 9,
    color: accent,
    bold: true,
  });
  y += 2;
  write(note.title || "Nota sem título", {
    size: 25,
    bold: true,
    leading: 11.2,
  });
  y += 2;
  write(
    "Atualização em " + date(note.updated_at) + " às " + clock(note.updated_at),
    { size: 9.5, color: muted },
  );
  if (note.tags?.length) {
    y += 2;
    write(note.tags.map((t) => "#" + t).join("     "), {
      size: 9.5,
      color: accent,
      bold: true,
    });
  }
  y += 6;
  rule(y);
  y += 8;
  if (note.kind === "checklist") {
    const items = JSON.parse(note.content || "[]");
    const done = items.filter((t) => t.done).length;
    const pct = items.length ? done / items.length : 0;
    fit(30);
    font(10, ink, true).text(
      done + " de " + items.length + " tarefas concluídas",
      left,
      y + 4,
    );
    font(10, accent, true).text(Math.round(pct * 100) + "%", right, y + 4, {
      align: "right",
    });
    pdf.setFillColor("#ededed").roundedRect(left, y + 8, width, 2, 1, 1, "F");
    if (pct)
      pdf
        .setFillColor(accent)
        .roundedRect(left, y + 8, width * pct, 2, 0.8, 0.8, "F");
    y += 18;
    for (const item of items) {
      fit(13);
      write(item.text, {
        x: left + 10,
        color: item.done ? muted : ink,
        first: (top) => {
          const cy = top + 0.2;
          pdf
            .setDrawColor(item.done ? accent : "#959595")
            .setLineWidth(0.35)
            .setFillColor(accent)
            .roundedRect(left, cy, 4.8, 4.8, 1, 1, item.done ? "F" : "S");
          if (item.done)
            pdf
              .setDrawColor("#ffffff")
              .setLineWidth(0.55)
              .line(left + 1, cy + 2.4, left + 2, cy + 3.4)
              .line(left + 2, cy + 3.4, left + 3.9, cy + 1.3);
        },
      });
      y += 3.5;
      rule(y);
      y += 4.5;
    }
  } else if (note.kind !== "chat" && note.content) {
    for (const block of note.content.split(/\r?\n\r?\n/)) {
      const heading = /^#{1,3} ([^\n]+)(?:\r?\n|$)/.exec(block);
      if (heading) {
        fit(17);
        write(heading[1], { size: 14, bold: true });
        y += 1;
      }
      const body = block.slice(heading?.[0].length || 0);
      if (body || !heading) write(body);
      y += 3.2;
    }
  }
  let lastDate;
  for (const m of note.messages || []) {
    const day = date(m.sent_at);
    fit(day !== lastDate ? 29 : 16);
    if (day !== lastDate) {
      write(day.toUpperCase(), { size: 9, color: muted, bold: true });
      y += 4;
      lastDate = day;
    }
    write(m.sender + "   ·   " + clock(m.sent_at), {
      size: 10,
      color: accent,
      bold: true,
      x: 27,
      first: (top) =>
        pdf.setFillColor(accent).circle(21.5, top + 2.3, 1.35, "F"),
    });
    y += 0.7;
    if (m.body) write(m.body, { x: 27 });
    if (m.media_name)
      write("Anexo · " + m.media_name, { x: 27, size: 9, color: muted });
    y += 5;
  }
  const media = [
    ...(note.attachments || []),
    ...(note.messages || [])
      .filter((m) => m.media_path)
      .map((m) => ({
        id: m.media_path,
        mime: m.media_mime,
        name: m.media_name,
      })),
  ];
  for (const [index, item] of media.entries()) {
    const image = await attachmentImage(item, getMedia).catch(() => null);
    const space =
      274 -
      y -
      (index ? 15 : 28) -
      (media.length > index + 1 && !media[index + 1].mime?.startsWith("image/")
        ? 14
        : 0);
    // Keep the first photo beside the note when resizing avoids a page break.
    if (image && image.h > space && space >= Math.max(45, image.h * 0.4)) {
      image.w *= space / image.h;
      image.h = space;
    }
    fit((image?.h || 0) + (index ? 15 : 28));
    if (!index) {
      y += 4;
      write("ANEXOS   /   " + media.length, {
        size: 9,
        bold: true,
        color: accent,
      });
      y += 5;
    }
    if (image) {
      pdf.addImage(image.data, "JPEG", left, y, image.w, image.h);
      y += image.h + 2;
    }
    const kind =
      item.mime === "text/plain"
        ? "TXT"
        : item.mime?.split("/")[1]?.toUpperCase();
    const label = image ? "" : (kind || "ARQUIVO") + "   /   ";
    write(label + (item.name || "Anexo " + (index + 1)), {
      color: muted,
      size: 9.5,
    });
    y += 5;
  }
  const count = pdf.getNumberOfPages();
  for (let page = 1; page <= count; page++) {
    pdf.setPage(page);
    rule(280);
    pdf.setFillColor(accent).rect(left, 279.6, 10, 0.8, "F");
    font(9, ink, true).text("Nórven", left, 287);
    font(9, muted).text("Página " + page + " de " + count, right, 287, {
      align: "right",
    });
  }
  return pdf.output("arraybuffer");
}
