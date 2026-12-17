// 確認テストの得点を、匿名の集計に加えるAPI。受講者向けのため認証なし。
// 出題した回と照合し(lib/learning/runs.ts)、日別の合計だけを保存する。問題や回答の内容は受け取らない。

import { invalidJsonResponse, readJsonObject } from '@/lib/http/json'
import { takeQuizRun } from '@/lib/learning/runs'
import { countQuizResult } from '@/lib/learning/store'
import { isSameOriginRequest } from '@/lib/presenter/auth'

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: '不正なリクエスト元です' }, { status: 403 })
  }
  const body = await readJsonObject(request)
  const results = takeQuizRun(body?.runId, body?.pages)
  if (!results) return invalidJsonResponse()
  countQuizResult(results)
  return new Response(null, { status: 204 })
}
