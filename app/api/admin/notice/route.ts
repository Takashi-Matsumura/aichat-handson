// /presenter の「プロンプト配信」タブから、チャット画面上部のお知らせを取得・変更する。
// 講師のみ利用できる(lib/presenter/auth.ts の requirePresenter)。

import { invalidJsonResponse, readJsonObject } from '@/lib/http/json'
import { requirePresenter } from '@/lib/presenter/auth'
import { getNotice, parseNoticeInput, saveNotice } from '@/lib/presenter/notice'

export async function GET(request: Request) {
  const denied = await requirePresenter(request)
  if (denied) return denied
  return Response.json({ notice: getNotice() })
}

export async function POST(request: Request) {
  const denied = await requirePresenter(request)
  if (denied) return denied
  const body = await readJsonObject(request)
  if (!body) return invalidJsonResponse()
  const input = parseNoticeInput(body)
  if (typeof input === 'string') return Response.json({ error: input }, { status: 400 })
  try {
    return Response.json({ notice: saveNotice(input) })
  } catch (err) {
    console.error('[notice] failed to save:', err)
    return Response.json({ error: 'お知らせを保存できませんでした' }, { status: 500 })
  }
}
