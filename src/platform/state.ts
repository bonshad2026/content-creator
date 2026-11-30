import fs from "node:fs";
import path from "node:path";
import { openSqliteRepository } from "./state-repository.ts";
import { newId } from "./ids.ts";
export { newId } from "./ids.ts";

export interface Usage {
  tokens: number;
  cost: number;
  requests?: number;
  unpriced?: boolean;
}

export interface UserRecord {
  id: string;
  phone: string;
  name: string;
  usage: Usage;
  createdAt?: number;
  plan?: string | null;
  planUntil?: number | null;
  adminNote?: string;
  taste?: string[];
  voice?: { day: string; n: number };
  style?: unknown;
  samples?: unknown[];
  profile?: { hash: string; learned: unknown; text: string; updatedAt: number } | null;
  brand?: { color?: string; handle?: string; outro?: boolean; watermark?: boolean; logo?: string } | null;
}

export interface JobRecord {
  id: string;
  userId: string;
  kind: string;
  status: string;
  createdAt: number;
  frames?: string[];
  inputs?: Array<{ n: number; type: string; file: string; duration: number }>;
  usage?: Usage;
  error?: string | null;
  errorCode?: string | null;
  stage?: string | null;
  isPreview?: boolean;
  previewCancelled?: boolean;
  [key: string]: unknown;
}

export interface PlanRecord {
  id: string;
  name: string;
  reelsPerDay: number | null;
  reelsPerMonth: number | null;
  postsPerDay: number | null;
}

/** The application's persisted collections. Legacy fields stay indexable. */
export interface AppState {
  users: Record<string, UserRecord>;
  sessions: Record<string, string>;
  jobs: JobRecord[];
  plans?: Record<string, PlanRecord>;
  settings?: { defaultPlan?: string; [key: string]: unknown };
  uploads?: Record<string, { userId: string; size: number; [key: string]: unknown }>;
  contents?: Array<Record<string, any>>;
  contentTemplates?: { schemaVersion: number; records: Record<string, any> };
  edits?: Array<Record<string, any>>;
  [key: string]: unknown;
}

// DATA_DIR lets tests and demo runs use their own data without touching the real one.
export const DATA_DIR = path.resolve(process.env.DATA_DIR || "data");
export const uploadDir = path.join(DATA_DIR, "uploads");
const legacyFile = path.join(DATA_DIR, "db.json");
fs.mkdirSync(uploadDir, { recursive: true });

const repository = openSqliteRepository(path.join(DATA_DIR, "state.sqlite"));
const stored = await repository.read();
const db: AppState =
  stored !== undefined
    ? JSON.parse(stored)
    : fs.existsSync(legacyFile)
      ? JSON.parse(fs.readFileSync(legacyFile, "utf8"))
      : { users: {}, sessions: {}, jobs: [] };
if (stored === undefined) await repository.write(JSON.stringify(db));

export const getDb = (): AppState => db;

let saveTimer: NodeJS.Timeout | null = null;
let pendingWrite: Promise<void> = Promise.resolve();

/** Write the current state now and resolve once SQLite has committed it. */
export function checkpoint(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const snapshot = JSON.stringify(db);
  pendingWrite = pendingWrite.catch(() => {}).then(() => repository.write(snapshot));
  return pendingWrite;
}

export function save(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    checkpoint().catch(error => {
      console.error("Failed to persist application state", error);
      process.exit(1);
    });
  }, 150);
}

export function saveFrames(dataUrls: string[], prefix: string): string[] {
  return dataUrls.map((dataUrl, index) => {
    const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, "");
    const name = `${prefix}-${index}-${newId(6)}.jpg`;
    fs.writeFileSync(path.join(uploadDir, name), Buffer.from(base64, "base64"));
    return `/uploads/${name}`;
  });
}

export const readFrameB64 = (url: string): string =>
  fs.readFileSync(path.join(uploadDir, path.basename(url))).toString("base64");

export function deleteFrames(urls: string[] = []): void {
  for (const url of urls) fs.rmSync(path.join(uploadDir, path.basename(url)), { force: true });
}
