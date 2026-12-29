import { downloadFile, fileName, markdown, readCompleteNote } from "../documents.js";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { mobileApi, mobileMediaUrl } from "./storage.js";
const filename = (value) =>
  String(value || "Nota Nórven")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .slice(0, 190);
const base64 = (bytes) => {
  let result = "";
  for (let i = 0; i < bytes.length; i += 16384)
    result += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(result);
};
export async function shareMobileFile(
  name,
  data,
  mime = "application/octet-stream",
  options = {},
) {
  if (import.meta.env.MODE === "web") return downloadFile(data, name, mime);
  const bytes =
    typeof data === "string"
      ? new TextEncoder().encode(data)
      : new Uint8Array(data);
  const path = "exports/" + Date.now() + "-" + filename(name);
  const file = await Filesystem.writeFile({
    path,
    directory: Directory.Cache,
    data: base64(bytes),
    recursive: true,
  });
  if (options.email) {
    const { EmailComposer } = await import("capacitor-email-composer");
    const path = file.uri.startsWith("file:")
      ? decodeURIComponent(new URL(file.uri).pathname)
      : file.uri;
    try {
      await EmailComposer.open({
        to: [options.email],
        subject: name,
        body: "Arquivo compartilhado pelo Nórven.",
        isHtml: false,
        attachments: [{ type: "absolute", path, name }],
      });
    } catch {
      throw Error(
        "Não foi possível abrir o e-mail. Configure um aplicativo de e-mail ou use Exportar PDF para compartilhar.",
      );
    }
  } else
    await Share.share({
      title: name,
      files: [file.uri],
      dialogTitle: "Salvar ou compartilhar pelo Nórven",
    });
  return file.uri;
}
export async function shareMobileMedia(id, name) {
  const url = await mobileMediaUrl(id);
  if (!url)
    throw Error(
      "Este anexo ainda não foi baixado neste aparelho. Sincronize para baixá-lo.",
    );
  const response = await fetch(url);
  if (!response.ok) throw Error("Não foi possível abrir o anexo local.");
  return shareMobileFile(name || "Anexo Nórven", await response.arrayBuffer());
}
export async function exportMobileBackup() {
  const data = await mobileApi("/backup");
  return shareMobileFile(
    "Nórven-backup-" + new Date().toISOString().slice(0, 10) + ".elo-mobile",
    typeof data === "string" ? data : JSON.stringify(data),
    "application/json",
  );
}
export async function exportMobileNote(id, format = "md", options = {}) {
  const note = await readCompleteNote(mobileApi, id);
  if (format !== "pdf")
    return shareMobileFile(
      fileName(note.title, "md"),
      markdown(note),
      "text/markdown",
      options,
    );
  const { notePdf } = await import("../notePdf.js");
  const { notebooks } = await mobileApi("/state");
  const book = notebooks.find((b) => b.id === note.notebook_id);
  return shareMobileFile(
    fileName(note.title, "pdf"),
    await notePdf(note, book?.name, mobileMediaUrl),
    "application/pdf",
    options,
  );
}
