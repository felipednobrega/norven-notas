import assert from "node:assert/strict";
import test from "node:test";
import {
  markdown,
  fileName,
  parseNoteFile,
  readCompleteNote,
} from "../src/documents.js";

test("Markdown conserva título, etiquetas compostas e parágrafos", () => {
  const note = {
    kind: "text",
    title: "São João",
    content: "- [ ] texto\n\n#fim\n",
    tags: ["produção", "minha agenda"],
  };
  const result = parseNoteFile("arquivo.md", markdown(note));
  assert.deepEqual(result, {
    title: note.title,
    tags: note.tags,
    content: note.content,
  });
  assert.equal(
    parseNoteFile("arquivo.txt", "# título\ntexto").content,
    "# título\ntexto",
  );
  assert.throws(() => parseNoteFile("exemplo.pdf", "%PDF"), /Escolha/);
});
test("Uma lista editável sobrevive à exportação, inclusive com quebras de linha", () => {
  for (const items of [
    [],
    [
      { text: "Teste\n  um", done: false },
      { text: "Revisar", done: true },
    ],
  ]) {
    const note = {
      title: "Plano",
      kind: "checklist",
      content: JSON.stringify(items),
      tags: [],
    };
    assert.deepEqual(parseNoteFile("plano.md", markdown(note)), note);
  }
  assert.equal(
    parseNoteFile("plano.md", "# Plano\r\n\r\n- [x] OK\r\n- [ ] Hoje\r\n").kind,
    "checklist",
  );
});
test("Nome de arquivo mantém extensão, caracteres válidos e limite em bytes", () => {
  assert.equal(fileName("Plano / 2026", "pdf"), "Plano - 2026.pdf");
  assert.ok(Buffer.byteLength(fileName("📁".repeat(150), "pdf")) <= 184);
  assert.equal(fileName("..", "md"), "Nota Nórven.md");
});
test("Conversa paginada preserva a ordem e usa o cursor completo", async () => {
  const pages = [
    { total_messages: 3, messages: [{ id: "a/3", sent_at: 1 }] },
    { messages: [{ id: "a/1" }, { id: "a/2" }] },
  ];
  const { messages } = await readCompleteNote(async (path) => {
    if (pages.length === 1) assert.match(path, /before=1&before_id=a%2F3/);
    return pages.shift();
  }, "id");
  assert.deepEqual(
    messages.map((m) => m.id),
    ["a/1", "a/2", "a/3"],
  );
  await assert.rejects(
    readCompleteNote(
      async () => ({ total_messages: 10, messages: [{ id: "x", sent_at: 2 }] }),
      "id",
    ),
    /mudou/,
  );
});
