import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH = path.join(process.cwd(), 'data', 'farm.db');

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  _db = new Database(DB_PATH);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  migrate(_db);
  return _db;
}

function migrate(db: Database.Database) {
  // Add unit_weights column for existing DBs
  try { db.exec(`ALTER TABLE generations ADD COLUMN unit_weights BLOB`); } catch {}
  try { db.exec(`ALTER TABLE populations ADD COLUMN mutation_rate REAL NOT NULL DEFAULT 0.05`); } catch {}
  try { db.exec(`ALTER TABLE populations ADD COLUMN reproduction_rate REAL NOT NULL DEFAULT 0.5`); } catch {}

  db.exec(`
    CREATE TABLE IF NOT EXISTS populations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      unit_count INTEGER NOT NULL DEFAULT 50,
      ray_count INTEGER NOT NULL DEFAULT 8,
      sim_duration INTEGER NOT NULL DEFAULT 60,
      tick_rate INTEGER NOT NULL DEFAULT 60,
      nn_config TEXT NOT NULL,
      map_config TEXT NOT NULL,
      fitness_type TEXT NOT NULL DEFAULT 'target',
      mutation_rate REAL NOT NULL DEFAULT 0.05,
      reproduction_rate REAL NOT NULL DEFAULT 0.5,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS generations (
      id TEXT PRIMARY KEY,
      population_id TEXT NOT NULL REFERENCES populations(id) ON DELETE CASCADE,
      generation_number INTEGER NOT NULL,
      blob BLOB NOT NULL,
      fitness_scores TEXT NOT NULL,
      alpha_weights TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_generations_population
      ON generations(population_id, generation_number);
  `);
}
