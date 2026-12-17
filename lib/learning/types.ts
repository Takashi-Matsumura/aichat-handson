// 学習状況(/presenter「学習状況」)の型と期間の定義。画面側からも import するため、
// node:sqlite に依存する lib/learning/store.ts とは分けておく(lib/analytics/types.ts と同じ理由)。

export const LEARNING_RANGES = {
  today: { label: '今日', days: 1 },
  '7d': { label: '7日間', days: 7 },
  '30d': { label: '30日間', days: 30 },
} as const

export type LearningRange = keyof typeof LEARNING_RANGES

export function parseLearningRange(value: string | null): LearningRange {
  return value !== null && Object.hasOwn(LEARNING_RANGES, value) ? (value as LearningRange) : 'today'
}

/** 受験1回分の、テキストごとの正解数。 */
export type PageResult = { pageId: number; correct: number; total: number }

// 得点率の区分。上から順に、min 以上なら該当する。
export const SCORE_BANDS = [
  { label: '全問正解', min: 1 },
  { label: '80%以上', min: 0.8 },
  { label: '60〜79%', min: 0.6 },
  { label: '40〜59%', min: 0.4 },
  { label: '40%未満', min: 0 },
] as const

export type LearningResponse = {
  texts: { pageId: number; title: string; views: number; promptUses: number; correct: number; total: number }[]
  quiz: {
    started: number
    completed: number
    failed: number
    /** 完了した受験の平均得点率(0〜1)。完了が無ければ null。 */
    averageRate: number | null
    scoreBands: { label: string; count: number }[]
  }
  daily: { day: string; views: number; completed: number }[]
}
