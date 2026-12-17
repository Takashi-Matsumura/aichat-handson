// llama-server の GET /slots から、同時処理枠の使用数を調べる。
// 応答には生成パラメータなども含まれるため、件数だけを取り出して他は捨てる。

import type { SlotUsage } from './types'

const TIMEOUT_MS = 2000

export function parseSlots(body: unknown): SlotUsage | null {
  if (!Array.isArray(body) || body.length === 0) return null
  return { busy: body.filter((slot) => slot?.is_processing === true).length, total: body.length }
}

// --no-slots で起動している、停止中、応答が遅いなどで取得できなければ null。
export async function fetchSlotUsage(baseUrl: string): Promise<SlotUsage | null> {
  try {
    const res = await fetch(`${baseUrl}/slots`, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' })
    if (!res.ok) {
      await res.body?.cancel()
      return null
    }
    return parseSlots(await res.json())
  } catch {
    return null
  }
}
