import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

export interface RunRecord {
  id: string;
  createdAt: string;
  headSha: string;
  pipeline: string;
  verdict: string;
  findings: number;
  blocking: number;
  costUsd?: number;
  reportPath?: string;
  previousId?: string;
}

interface RunRow {
  id: string;
  created_at: string;
  head_sha: string;
  pipeline: string;
  verdict: string;
  findings: number;
  blocking: number;
  cost_usd: number | null;
  report_path: string | null;
  previous_id: string | null;
}

export function defaultDbPath(env: NodeJS.ProcessEnv = process.env): string {
  const base = env.XDG_DATA_HOME ?? join(homedir(), ".local", "share");
  return resolve(base, "greengate", "greengate.db");
}

function open(path: string): Database {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true });
  db.run(`CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    head_sha TEXT NOT NULL,
    pipeline TEXT NOT NULL,
    verdict TEXT NOT NULL,
    findings INTEGER NOT NULL,
    blocking INTEGER NOT NULL,
    cost_usd REAL,
    report_path TEXT,
    previous_id TEXT
  )`);
  return db;
}

function toRecord(row: RunRow): RunRecord {
  return {
    id: row.id,
    createdAt: row.created_at,
    headSha: row.head_sha,
    pipeline: row.pipeline,
    verdict: row.verdict,
    findings: row.findings,
    blocking: row.blocking,
    costUsd: row.cost_usd ?? undefined,
    reportPath: row.report_path ?? undefined,
    previousId: row.previous_id ?? undefined,
  };
}

/** One run per head_sha and pipeline; a rerun points at the previous one. */
export function saveRun(record: RunRecord, dbPath = defaultDbPath()): RunRecord {
  const db = open(dbPath);
  try {
    const previous = db
      .query<RunRow, [string, string]>(
        "SELECT * FROM runs WHERE head_sha = ? AND pipeline = ? ORDER BY created_at DESC LIMIT 1",
      )
      .get(record.headSha, record.pipeline);
    const saved: RunRecord = { ...record, previousId: previous?.id };
    db.query(
      `INSERT OR REPLACE INTO runs
       (id, created_at, head_sha, pipeline, verdict, findings, blocking, cost_usd, report_path, previous_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      saved.id,
      saved.createdAt,
      saved.headSha,
      saved.pipeline,
      saved.verdict,
      saved.findings,
      saved.blocking,
      saved.costUsd ?? null,
      saved.reportPath ?? null,
      saved.previousId ?? null,
    );
    return saved;
  } finally {
    db.close();
  }
}

export function listRuns(limit = 20, dbPath = defaultDbPath()): RunRecord[] {
  const db = open(dbPath);
  try {
    return db
      .query<RunRow, [number]>("SELECT * FROM runs ORDER BY created_at DESC LIMIT ?")
      .all(limit)
      .map(toRecord);
  } finally {
    db.close();
  }
}

export function getRun(id: string, dbPath = defaultDbPath()): RunRecord | undefined {
  const db = open(dbPath);
  try {
    const row = db.query<RunRow, [string]>("SELECT * FROM runs WHERE id = ?").get(id);
    return row ? toRecord(row) : undefined;
  } finally {
    db.close();
  }
}

export function cleanRuns(olderThanDays: number, dbPath = defaultDbPath()): number {
  const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString();
  const db = open(dbPath);
  try {
    return db.run("DELETE FROM runs WHERE created_at < ?", [cutoff]).changes;
  } finally {
    db.close();
  }
}
