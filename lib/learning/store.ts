// 学習状況の保存と集計。
//
// 保存するのは日別の合計値だけで、誰が・何時に・何を、という1件ごとの記録は残さない。
// 行数は「日数 × テキスト数(または得点の種類)」で頭打ちになるので、受講者が何度送信しても増え続けない。

import { getDb } from '@/lib/analytics/db'
import { HANDSON_PAGES } from '@/lib/handson/pages'
import { LEARNING_RANGES, SCORE_BANDS, type LearningRange, type LearningResponse, type PageResult } from './types'

// コンテナの時刻はUTCなので、日付の区切りは日本時間に固定する(YYYY-MM-DD)。
export function toDay(at: number): string {
  return new Date(at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })
}

const TEXT_COLUMNS = { view: 'views', prompt: 'prompt_uses' } as const
export type TextEvent = keyof typeof TEXT_COLUMNS

export function isTextEvent(value: unknown): value is TextEvent {
  return typeof value === 'string' && Object.hasOwn(TEXT_COLUMNS, value)
}

export function countTextEvent(event: TextEvent, pageId: number, now = Date.now()): void {
  const column = TEXT_COLUMNS[event]
  getDb()
    .prepare(
      `INSERT INTO learning_texts (day, page_id, ${column}) VALUES (?, ?, 1)
       ON CONFLICT(day, page_id) DO UPDATE SET ${column} = ${column} + 1`,
    )
    .run(toDay(now), pageId)
}

export function countQuizEvent(event: 'started' | 'failed', now = Date.now()): void {
  getDb()
    .prepare(
      `INSERT INTO learning_quiz (day, ${event}) VALUES (?, 1)
       ON CONFLICT(day) DO UPDATE SET ${event} = ${event} + 1`,
    )
    .run(toDay(now))
}

// results は検証済みであること(lib/learning/runs.ts の takeQuizRun)。
export function countQuizResult(results: PageResult[], now = Date.now()): void {
  const db = getDb()
  const day = toDay(now)
  const correct = results.reduce((sum, r) => sum + r.correct, 0)
  const total = results.reduce((sum, r) => sum + r.total, 0)
  const addPage = db.prepare(
    `INSERT INTO learning_texts (day, page_id, quiz_correct, quiz_total) VALUES (?, ?, ?, ?)
     ON CONFLICT(day, page_id) DO UPDATE SET
       quiz_correct = quiz_correct + excluded.quiz_correct, quiz_total = quiz_total + excluded.quiz_total`,
  )
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(
      `INSERT INTO learning_scores (day, correct, total, count) VALUES (?, ?, ?, 1)
       ON CONFLICT(day, correct, total) DO UPDATE SET count = count + 1`,
    ).run(day, correct, total)
    for (const r of results) addPage.run(day, r.pageId, r.correct, r.total)
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

export function getLearningStats(range: LearningRange, now = Date.now()): LearningResponse {
  const db = getDb()
  const days = Array.from({ length: LEARNING_RANGES[range].days }, (_, i) => toDay(now - i * 86_400_000)).reverse()
  const from = days[0]

  const texts = db
    .prepare(
      `SELECT page_id AS pageId, SUM(views) AS views, SUM(prompt_uses) AS promptUses,
              SUM(quiz_correct) AS correct, SUM(quiz_total) AS total
       FROM learning_texts WHERE day >= ? GROUP BY page_id`,
    )
    .all(from) as Omit<LearningResponse['texts'][number], 'title'>[]
  const quiz = db
    .prepare('SELECT COALESCE(SUM(started), 0) AS started, COALESCE(SUM(failed), 0) AS failed FROM learning_quiz WHERE day >= ?')
    .get(from) as { started: number; failed: number }
  const scores = db.prepare('SELECT day, correct, total, count FROM learning_scores WHERE day >= ?').all(from) as {
    day: string
    correct: number
    total: number
    count: number
  }[]
  const dailyViews = db
    .prepare('SELECT day, SUM(views) AS views FROM learning_texts WHERE day >= ? GROUP BY day')
    .all(from) as { day: string; views: number }[]

  const scoreBands = SCORE_BANDS.map(({ label }) => ({ label, count: 0 }))
  for (const s of scores) scoreBands[SCORE_BANDS.findIndex((b) => s.correct / s.total >= b.min)].count += s.count
  const completed = scores.reduce((sum, s) => sum + s.count, 0)
  const answered = scores.reduce((sum, s) => sum + s.total * s.count, 0)
  const answeredCorrectly = scores.reduce((sum, s) => sum + s.correct * s.count, 0)

  return {
    texts: HANDSON_PAGES.map(({ id, title }) => {
      const row = texts.find((t) => t.pageId === id)
      return {
        pageId: id,
        title,
        views: row?.views ?? 0,
        promptUses: row?.promptUses ?? 0,
        correct: row?.correct ?? 0,
        total: row?.total ?? 0,
      }
    }),
    quiz: {
      started: quiz.started,
      failed: quiz.failed,
      completed,
      averageRate: answered > 0 ? answeredCorrectly / answered : null,
      scoreBands,
    },
    daily: days.map((day) => ({
      day,
      views: dailyViews.find((d) => d.day === day)?.views ?? 0,
      completed: scores.filter((s) => s.day === day).reduce((sum, s) => sum + s.count, 0),
    })),
  }
}
