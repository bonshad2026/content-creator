import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import express from "express";

const phase = process.argv[2];

if (!phase) {
  const draft = {
    id: "target", userId: "customer", status: "awaiting", fields: {},
    template: { id: "sample", fields: [], inputs: { maxProducts: 1 } },
    format: { id: "square" }, source: { id: "photo", file: "photo.png" },
  };
  const blocker = { ...draft, id: "blocker", userId: "other", attempt: "prior",
    operation: "analyze", status: "analyzing" };
  const legacy = JSON.stringify({ contents: [blocker, draft], users: {}, jobs: [], sessions: {} });
  for (const source of ["json", "sqlite-snapshot"]) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "creator-restart-"));
    try {
    fs.writeFileSync(path.join(directory, "db.json"), legacy);
    if (source === "sqlite-snapshot") {
      const oldDatabase = new DatabaseSync(path.join(directory, "state.sqlite"));
      oldDatabase.exec("CREATE TABLE application_state(id INTEGER PRIMARY KEY, snapshot TEXT NOT NULL)");
      oldDatabase.prepare("INSERT INTO application_state VALUES (1, ?)").run(legacy);
      oldDatabase.close();
      fs.writeFileSync(path.join(directory, "db.json"), '{"stale":true}');
    }
    for (const content of [blocker, draft]) {
      const folder = path.join(directory, "contents", content.id);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, "photo.png"), "offline provider fixture");
    }
    for (const step of ["submit", "resume"]) {
      execFileSync(process.execPath, [fileURLToPath(import.meta.url), step], {
        env: { ...process.env, DATA_DIR: directory, GAPGPT_API_KEY: "" }, timeout: 30000,
      });
    }
    assert.equal(fs.readFileSync(path.join(directory, "db.json"), "utf8"),
      source === "json" ? legacy : '{"stale":true}');
    console.log(`Accepted HTTP submission survives abrupt exit after ${source} migration.`);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
} else {
  const { getDb, save, checkpoint } = await import("../src/platform/state.ts");
  const { contentRoutes } = await import("../src/content/content-routes.js");
  const db = getDb();
  const target = db.contents.find(content => content.id === "target");
  if (phase === "resume") {
    assert.equal(target.operation, "analyze");
    assert.equal(target.stage, "queued");
    assert.equal(target.brief, "customer brief");
    assert.equal(target.locked, true);
  }

  const app = express();
  app.use(express.json());
  const routes = contentRoutes(app, {
    db, save, checkpoint,
    requireUser(req, res, next) { req.user = { id: "customer" }; next(); },
    wrap: handler => handler,
    providers: { json: async () => phase === "submit"
      ? new Promise(() => {})
      : { data: { certain: false, products: [], question: "کدام محصول؟", choices: [] } } },
  });
  if (phase === "submit") {
    const server = app.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    const url = "http://127.0.0.1:" + server.address().port + "/api/content/target/submit";
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "customer brief" }) });
    assert.equal(response.status, 202, await response.text());
    process.exit(0);
  }
  await routes.idle();
  assert.equal(target.status, "awaiting");
  assert.ok(target.question);
}
