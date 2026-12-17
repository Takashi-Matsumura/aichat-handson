// AI利用ログの永続化先(SQLite)。
//
// このテーブルは会場全体の集計(/presenter の利用統計)のためだけに存在し、
// 個人を特定できる情報(プロンプト本文・応答本文・セッションID)は一切保存しない。
// 個人統計はブラウザ側(lib/personal-stats.ts)で完結させる設計のため。
//
// dev の HMR でモジュールが再評価されてもコネクションを開き直さないよう、
// 他のインメモリストア(lib/rag/store.ts等)と同様に globalThis に固定して保持する。

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const DB_PATH = process.env.ANALYTICS_DB_PATH ?? path.join(process.cwd(), "data", "analytics.db");

function createDb(): DatabaseSync {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_requests (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      input_tokens INTEGER,
      output_tokens INTEGER,
      estimated_cost REAL,
      latency_ms INTEGER,
      status TEXT NOT NULL,
      error_message TEXT,
      created_at TEXT NOT NULL,
      business_category TEXT,
      usage_purpose TEXT,
      task_type TEXT,
      improvement_type TEXT,
      automation_potential TEXT,
      sensitivity_level TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_ai_requests_created_at ON ai_requests(created_at);
    -- 負荷状況の推移。at(エポックミリ秒)から1分間の最大値(lib/load/)
    CREATE TABLE IF NOT EXISTS load_samples (
      at INTEGER PRIMARY KEY,
      connections INTEGER NOT NULL,
      active_chats INTEGER NOT NULL,
      waiting_chats INTEGER NOT NULL,
      slots1 INTEGER,
      slots2 INTEGER
    );
    -- 学習状況(lib/learning/)。匿名の日別合計だけを持ち、1件ごとの記録は残さない
    CREATE TABLE IF NOT EXISTS learning_texts (
      day TEXT NOT NULL,
      page_id INTEGER NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      prompt_uses INTEGER NOT NULL DEFAULT 0,
      quiz_correct INTEGER NOT NULL DEFAULT 0,
      quiz_total INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day, page_id)
    );
    CREATE TABLE IF NOT EXISTS learning_quiz (
      day TEXT PRIMARY KEY,
      started INTEGER NOT NULL DEFAULT 0,
      failed INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS learning_scores (
      day TEXT NOT NULL,
      correct INTEGER NOT NULL,
      total INTEGER NOT NULL,
      count INTEGER NOT NULL,
      PRIMARY KEY (day, correct, total)
    );
  `);
  // 既存のDBには後から追加した列が無いので補う。
  const columns = db.prepare("PRAGMA table_info(ai_requests)").all().map((c) => c.name);
  for (const column of ["first_token_ms", "total_ms"]) {
    if (!columns.includes(column)) db.exec(`ALTER TABLE ai_requests ADD COLUMN ${column} INTEGER`);
  }
  return db;
}

const globalForDb = globalThis as unknown as { __analyticsDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  return globalForDb.__analyticsDb ?? (globalForDb.__analyticsDb = createDb());
}
