// 受講者のブラウザから、ハンズオンテキストの閲覧・例文の利用を匿名で数えるAPI。
// 受講者向けのため認証なし。日別の合計に1を足すだけで、Cookieなどの識別情報は読まない。

import { HANDSON_PAGES } from '@/lib/handson/pages'
import { invalidJsonResponse, readJsonObject } from '@/lib/http/json'
import { countTextEvent, isTextEvent } from '@/lib/learning/store'
import { isSameOriginRequest } from '@/lib/presenter/auth'

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: '不正なリクエスト元です' }, { status: 403 })
  }
  const body = await readJsonObject(request)
  const page = HANDSON_PAGES.find((p) => p.id === body?.pageId)
  if (!page || !isTextEvent(body?.event)) return invalidJsonResponse()
  countTextEvent(body.event, page.id)
  return new Response(null, { status: 204 })
}
