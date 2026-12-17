// 受講者のブラウザから、学習状況の匿名集計へ「+1」を送る。送信に失敗しても学習の妨げにしない。

const VIEWED_KEY = 'handson-viewed-today'

function post(url: string, body: object): void {
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {})
}

// 同じブラウザの同じテキストは1日1回だけ数える。数えたかどうかの記録はブラウザの中だけに置く。
export function reportTextView(pageId: number): void {
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })
  try {
    const saved = JSON.parse(localStorage.getItem(VIEWED_KEY) ?? 'null') as { day?: string; pages?: number[] } | null
    const pages = saved?.day === day && Array.isArray(saved.pages) ? saved.pages : []
    if (pages.includes(pageId)) return
    localStorage.setItem(VIEWED_KEY, JSON.stringify({ day, pages: [...pages, pageId] }))
  } catch {
    // 保存できない環境では、重複して数えないよう送らない
    return
  }
  post('/api/learning', { event: 'view', pageId })
}

export function reportPromptUse(pageId: number): void {
  post('/api/learning', { event: 'prompt', pageId })
}

export function reportQuizResult(runId: string, pages: { pageId: number; correct: number; total: number }[]): void {
  post('/api/quiz/result', { runId, pages: pages.map(({ pageId, correct, total }) => ({ pageId, correct, total })) })
}
