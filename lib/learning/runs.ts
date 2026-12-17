// 出題した確認テストの控え(プロセス内メモリ)。
//
// 採点はブラウザ側で行うため、得点はクライアントの申告になる。でたらめな値や二重送信で集計が
// 崩れないよう、サーバーが実際に出題した回に限り、出題数の範囲内で1回だけ受け付ける。
// 控えるのはテキストごとの出題数だけで、セッションとは結び付けない。再起動すると消え、
// その時点で解いている途中だった分は集計されない。

import type { PageResult } from './types'

// 上限を超えたら古いものから捨てる。
const MAX_RUNS = 1000

const globalForRuns = globalThis as unknown as { __quizRuns?: Map<string, Map<number, number>> }
const runs = globalForRuns.__quizRuns ?? (globalForRuns.__quizRuns = new Map())

export function startQuizRun(): string {
  const id = crypto.randomUUID()
  runs.set(id, new Map())
  while (runs.size > MAX_RUNS) runs.delete(runs.keys().next().value!)
  return id
}

export function addRunQuestion(id: string, pageId: number): void {
  const run = runs.get(id)
  run?.set(pageId, (run.get(pageId) ?? 0) + 1)
}

export function discardQuizRun(id: string): void {
  runs.delete(id)
}

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0

// 申告された結果が出題内容と矛盾しなければ、控えを消して検証済みの結果を返す。それ以外は null。
export function takeQuizRun(id: unknown, pages: unknown): PageResult[] | null {
  const run = typeof id === 'string' ? runs.get(id) : undefined
  if (!run || !Array.isArray(pages) || pages.length === 0 || pages.length > run.size) return null
  const results = new Map<number, PageResult>()
  for (const page of pages) {
    const { pageId, correct, total } = (page ?? {}) as Record<string, unknown>
    if (!isCount(pageId) || !isCount(correct) || !isCount(total)) return null
    if (total === 0 || correct > total || total > (run.get(pageId) ?? 0) || results.has(pageId)) return null
    results.set(pageId, { pageId, correct, total })
  }
  runs.delete(id as string)
  return [...results.values()]
}
