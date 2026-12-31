import assert from "node:assert/strict";
import { resolve, extname } from "node:path";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { launchBrowser } from "./library-ui.mjs";
const db = new DatabaseSync(":memory:");
const server = createServer(async (req, res) => {
  try {
    const path = resolve(
      "dist",
      "." +
        new URL(req.url, "http://localhost").pathname.replace(
          /\/$/,
          "/index.html",
        ),
    );
    if (
      !path.startsWith(resolve("dist") + "/") &&
      !path.startsWith(resolve("dist") + "\\")
    )
      throw Error("path");
    const data = await readFile(path);
    res.setHeader(
      "Content-Type",
      {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
      }[extname(path)] || "application/octet-stream",
    );
    res.end(data);
  } catch {
    res.statusCode = 404;
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
const results = [];
await mkdir("test-results/mobile-layout", { recursive: true });
try {
  browser = await launchBrowser();
  for (const scenario of [
    "notifications-hung",
    "notifications-allowed",
    "database-hung",
    "native-string-error",
  ]) {
    const page = await browser.newPage();
    await page.setViewport({
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    });
    const media = new Map();
    const exports = new Map();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.exposeFunction(
      "eloNativeCall",
      async (plugin, method, o = {}) => {
        if (plugin === "Filesystem") {
          if (o.path.startsWith("media/")) {
            if (method === "writeFile") media.set(o.path, o.data);
            const content = media.get(o.path);
            if (!content) throw Error("Missing file");
            return {
              data: content,
              uri: "data:image/png;base64," + content,
              size: Buffer.from(content, "base64").length,
            };
          }
          if (method !== "writeFile") throw Error("Unexpected " + method);
          const bytes = Buffer.from(o.data, "base64");
          const uri = "file:///tmp/" + o.path;
          exports.set(uri, bytes);
          return { uri };
        }
        if (plugin === "Share" && method === "share") {
          const uri = o.files[0];
          const bytes = exports.get(uri);
          assert.ok(bytes);
          if (uri.endsWith(".pdf")) {
            assert.equal(bytes.toString("ascii", 0, 5), "%PDF-");
            assert.match(uri, /Nota offline disponível\.pdf$/);
            return { activityType: "pdf" };
          }
          if (uri.endsWith(".md")) {
            assert.match(bytes.toString(), /Nota offline disponível/);
            return { activityType: "md" };
          }
          assert.match(uri, /\.elo-mobile$/);
          const backup = JSON.parse(bytes.toString());
          assert.equal(backup.media.length, 1);
          assert.equal(backup.tables.attachments[0].name, "norven.png");
          assert.equal(backup.tables.notes[0].title, "Nota offline disponível");
          return { activityType: "backup" };
        }
        if (plugin !== "CapacitorSQLite") return {};
        const s = o.statement,
          v = o.values || [];
        if (method === "checkConnectionsConsistency") return { result: true };
        if (
          ["open", "close", "createConnection", "closeConnection"].includes(
            method,
          )
        )
          return {};
        if (method === "beginTransaction") {
          db.exec("BEGIN");
          return {};
        }
        if (method === "commitTransaction") {
          db.exec("COMMIT");
          return {};
        }
        if (method === "rollbackTransaction") {
          db.exec("ROLLBACK");
          return {};
        }
        if (method === "query") return { values: db.prepare(s).all(...v) };
        if (method === "run") {
          const r = db.prepare(s).run(...v);
          return { changes: { changes: Number(r.changes) } };
        }
        if (method === "execute") {
          for (const statement of o.statements
            .split(";")
            .map((s) => s.trim())
            .filter(Boolean)) {
            assert.equal(db.prepare(statement).columns().length, 0);
            db.exec(statement);
          }
          return { changes: { changes: 0 } };
        }
        throw Error("Unexpected native call " + method);
      },
    );
    await page.evaluateOnNewDocument((scenario) => {
      window.androidBridge = {};
      const headers = {
        Filesystem: ["writeFile", "readFile", "stat", "getUri"],
        Share: ["share"],
        CapacitorSQLite: [
          "checkConnectionsConsistency",
          "open",
          "close",
          "createConnection",
          "closeConnection",
          "beginTransaction",
          "commitTransaction",
          "rollbackTransaction",
          "query",
          "run",
          "execute",
        ],
        LocalNotifications: [
          "checkPermissions",
          "getDeliveredNotifications",
          "getPending",
          "schedule",
          "cancel",
          "addListener",
          "removeListener",
        ],
      };
      if (scenario !== "notifications-hung") {
        const original = setTimeout;
        window.setTimeout = (fn, ms, ...args) =>
          original(fn, ms === 15000 ? 50 : ms === 30000 ? 150 : ms, ...args);
      }
      window.Capacitor = {
        PluginHeaders: Object.entries(headers).map(([name, methods]) => ({
          name,
          methods: methods.map((name) => ({
            name,
            rtype: name === "addListener" ? "callback" : "promise",
          })),
        })),
        nativeCallback: () => Promise.resolve("listener"),
        convertFileSrc: (path) => path,
        nativePromise: (plugin, method, o) => {
          if (plugin === "LocalNotifications") {
            if (method === "checkPermissions") {
              window.checkedPermission = true;
              return scenario === "notifications-hung"
                ? new Promise(() => {})
                : Promise.resolve({ display: "granted" });
            }
            if (method === "schedule") window.scheduled = JSON.parse(JSON.stringify(o.notifications));
            return Promise.resolve({ notifications: [] });
          }
          if (method === "open" && scenario === "database-hung")
            return new Promise(() => {});
          if (method === "open" && scenario === "native-string-error")
            return Promise.reject("Native startup rejected as a string");
          if (plugin === "Share")
            return window.eloNativeCall(plugin, method, o).then((result) => {
              window.pdfShared = result.activityType;
              return result;
            });
          return window.eloNativeCall(plugin, method, o);
        },
      };
    }, scenario);
    await page.goto(origin, { waitUntil: "networkidle0" });
    if (scenario === "notifications-hung") {
      await page.waitForSelector(".elo-app .workspace", {
        visible: true,
        timeout: 5000,
      });
      await page.waitForFunction(() => window.checkedPermission);
      await page.click(".elo-create");
      await page.waitForSelector(".editor-title");
      await page.click(".editor-title", { clickCount: 3 });
      await page.keyboard.press("Backspace");
      await page.type(".editor-title", "Nota offline disponível");
      await page.exposeFunction(
        "eloTestNoteSaved",
        () =>
          db.prepare("SELECT title FROM notes LIMIT 1").get()?.title ===
          "Nota offline disponível",
      );
      await page.waitForFunction(async () => await window.eloTestNoteSaved());
      await page.tap(".editor-text");
      await page.keyboard.type(
        "Revisar a proposta e preparar as imagens para a próxima reunião.",
      );
      await page.screenshot({
        path: "test-results/mobile-layout/native-editor.png",
      });
      await (
        await page.$(".editor input[type=file]")
      ).uploadFile(resolve("desktop/norven.png"));
      await page.waitForFunction(
        () => document.querySelector(".attachments img")?.naturalWidth > 0,
      );
      await page.waitForSelector(".editor-footer button:not(:disabled)");
      await page.tap('[aria-label="Exportar PDF"]');
      await page.waitForFunction(() => window.pdfShared === "pdf", {
        timeout: 7000,
      });
      await page.tap('[aria-label="Baixar texto"]');
      await page.waitForFunction(() => window.pdfShared === "md");
      await page.click(".modal > header button");
      await page.waitForFunction(() =>
        document.body.textContent.includes("Nota offline disponível"),
      );
      await page.reload({ waitUntil: "networkidle0" });
      await page.waitForFunction(() =>
        document.body.textContent.includes("Nota offline disponível"),
      );
      await page.tap(".elo-drawer-toggle");
      const filesButton = await page.waitForFunction(() =>
        [...document.querySelectorAll(".elo-nav button")].find((el) =>
          el.textContent.includes("Arquivos e backup"),
        ),
      );
      await filesButton.asElement().tap();
      await page.waitForSelector('a[href="#backup"]');
      await page.tap('a[href="#backup"]');
      await page.waitForFunction(() => window.pdfShared === "backup");
      const backupFile = [...exports.entries()].find(([uri]) =>
        uri.endsWith(".elo-mobile"),
      )[1];
      const path = resolve("test-results/mobile-layout/sample.elo-mobile");
      await writeFile(path, backupFile);
      // Clear just the ephemeral fixture, then restore the exported file twice.
      db.exec("DELETE FROM attachments; DELETE FROM revisions; DELETE FROM pins; DELETE FROM notes");
      media.clear();
      await page.reload({ waitUntil: "networkidle0" });
      for (let pass = 0; pass < 2; pass++) {
        await (await page.$('input[accept*="elo-mobile"]')).uploadFile(path);
        await page.waitForFunction(
          (p) =>
            document
              .querySelector(".toast")
              ?.textContent.includes(
                p === 0 ? "Backup importado" : "já estavam",
              ),
          {},
          pass,
        );
        assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notes").get().n, 1);
        assert.equal(
          db.prepare("SELECT COUNT(*) AS n FROM attachments").get().n,
          1,
        );
        assert.deepEqual(
          Buffer.from([...media.values()][0], "base64"),
          await readFile("desktop/norven.png"),
        );
      }
      const due = Date.now() + 3600000;
      db.prepare(
        "INSERT INTO reminders(id,title,due_at,created_at,updated_at,anchor_at) VALUES(?,?,?,?,?,?)",
      ).run("local-test", "Teste de agenda", due, Date.now(), Date.now(), due);
    } else if (scenario === "notifications-allowed") {
      await page.waitForFunction(() => window.scheduled?.length === 1);
      const [notice] = await page.evaluate(() => window.scheduled);
      assert.equal(notice.title, "Teste de agenda");
      assert.equal(notice.extra.eloReminderId, "local-test");
      assert.equal(
        new Date(notice.schedule.at).getTime(),
        db.prepare("SELECT due_at FROM reminders").get().due_at,
      );
    } else {
      await page.waitForSelector('[role="alert"]', { timeout: 5000 });
      const message = await page.$eval(
        '[role="alert"]',
        (el) => el.textContent,
      );
      assert.match(
        message,
        scenario === "database-hung"
          ? /Abrindo suas notas/
          : /Native startup rejected as a string/,
      );
      assert.equal(await page.$(".app-loading .spin"), null);
      assert.ok(
        (await page.$eval(".app-loading", (el) => el.textContent)).includes(
          "Reabrir aplicativo",
        ),
      );
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notes").get().n, 1);
    }
    await mkdir("test-results", { recursive: true });
    await page.screenshot({
      path: "test-results/startup-" + scenario + ".png",
    });
    assert.deepEqual(errors, []);
    results.push({ scenario, passed: true });
    await page.close();
  }
  await writeFile(
    "test-results/mobile-startup-ui.json",
    JSON.stringify(
      {
        scope:
          "React UI, mobile viewport, native Capacitor bridge simulated, real SQLite; not a physical Android device",
        results,
      },
      null,
      2,
    ),
  );
  console.log(results);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  db.close();
}
