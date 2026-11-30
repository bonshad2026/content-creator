import { DatabaseSync } from "node:sqlite";

/**
 * Persistence boundary for application state. A PostgreSQL implementation
 * must provide the same two operations and an equivalent durability guarantee.
 */
export interface StateRepository {
  read(): Promise<string | undefined>;
  write(snapshot: string): Promise<void>;
}

export function openSqliteRepository(filename: string): StateRepository {
  const database = new DatabaseSync(filename);
  database.exec("PRAGMA journal_mode = WAL");
  database.exec("PRAGMA synchronous = FULL");
  database.exec(`
    CREATE TABLE IF NOT EXISTS application_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      snapshot TEXT NOT NULL
    )
  `);
  database.exec(`
    CREATE TABLE IF NOT EXISTS state_collections (
      name TEXT PRIMARY KEY,
      shape TEXT NOT NULL CHECK (shape IN ('array', 'object', 'value'))
    );
    CREATE TABLE IF NOT EXISTS state_records (
      collection TEXT NOT NULL REFERENCES state_collections(name) ON DELETE CASCADE,
      record_key TEXT NOT NULL,
      position INTEGER NOT NULL,
      payload TEXT NOT NULL,
      PRIMARY KEY (collection, record_key)
    );
  `);
  const legacy = database.prepare("SELECT snapshot FROM application_state WHERE id = 1");
  const collections = database.prepare("SELECT name, shape FROM state_collections");
  const records = database.prepare("SELECT record_key, payload FROM state_records WHERE collection = ? ORDER BY position");
  const insertCollection = database.prepare("INSERT INTO state_collections VALUES (?, ?)");
  const insertRecord = database.prepare("INSERT INTO state_records VALUES (?, ?, ?, ?)");

  function writeRecords(snapshot: string) {
    const state: Record<string, unknown> = JSON.parse(snapshot);
    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec("DELETE FROM state_records; DELETE FROM state_collections");
      for (const [name, value] of Object.entries(state)) {
        const array = Array.isArray(value);
        const object = value !== null && typeof value === "object";
        insertCollection.run(name, array ? "array" : object ? "object" : "value");
        const entries: Array<[string, unknown]> = object ? Object.entries(value) : [["", value]];
        for (const [position, [key, payload]] of entries.entries()) {
          insertRecord.run(name, key, position, JSON.stringify(payload));
        }
      }
      database.exec("PRAGMA user_version = 1; COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }

  return {
    async read() {
      const version = database.prepare("PRAGMA user_version").get()?.user_version;
      if (version === 0) {
        const snapshot = legacy.get()?.snapshot;
        if (snapshot === undefined) return undefined;
        if (typeof snapshot !== "string") throw new Error("Invalid application snapshot");
        writeRecords(snapshot);
      } else if (version !== 1) {
        throw new Error("Unsupported application storage version");
      }
      return JSON.stringify(Object.fromEntries(collections.all().map(({name, shape}) => {
        if (typeof name !== "string") throw new Error("Invalid collection name");
        const entries = records.all(name).map(({record_key, payload}) => {
          if (typeof payload !== "string") throw new Error("Invalid stored record");
          return [String(record_key), JSON.parse(payload)] as const;
        });
        return [name, shape === "array" ? entries.map(([, value]) => value)
          : shape === "object" ? Object.fromEntries(entries) : entries[0]?.[1]];
      })));
    },
    async write(snapshot) {
      writeRecords(snapshot);
    },
  };
}
