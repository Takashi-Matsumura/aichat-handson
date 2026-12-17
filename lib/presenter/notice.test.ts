import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const INPUT = { enabled: true, text: '新しいお知らせ', showTextButton: false, showQuizButton: true, reshow: true }

let dir: string
let file: string

// 再起動した状態を再現するため、毎回メモリの内容を消してから読み込み直す。
async function restart() {
  delete (globalThis as Record<string, unknown>).__presenterNotice
  vi.resetModules()
  return import('./notice')
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'notice-'))
  file = path.join(dir, 'sub', 'notice.json')
  vi.stubEnv('NOTICE_PATH', file)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

describe('お知らせの保存', () => {
  it('一度も保存していなければ初期文を返す', async () => {
    const { getNotice, DEFAULT_NOTICE } = await restart()
    expect(getNotice()).toEqual(DEFAULT_NOTICE)
  })

  it('保存した内容は再起動しても残る', async () => {
    const saved = (await restart()).saveNotice(INPUT)
    expect(saved).not.toHaveProperty('reshow')
    expect((await restart()).getNotice()).toEqual(saved)
  })

  it('reshow を選んだときだけIDが変わる', async () => {
    const { getNotice, saveNotice } = await restart()
    const before = getNotice().id
    expect(saveNotice({ ...INPUT, reshow: false }).id).toBe(before)
    expect(saveNotice(INPUT).id).not.toBe(before)
  })

  it('表示しない設定では、下書きの文面を受講者に渡さない', async () => {
    const { getVisibleNotice, saveNotice } = await restart()
    saveNotice({ ...INPUT, enabled: false })
    expect(getVisibleNotice()).toBeNull()
  })

  it('ファイルが壊れていたら表示しない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const first = await restart()
    first.saveNotice(INPUT)
    writeFileSync(file, '{"text": 1}')
    const { getVisibleNotice } = await restart()
    expect(getVisibleNotice()).toBeNull()
    expect(readFileSync(file, 'utf-8')).toBe('{"text": 1}')
  })

  it('保存すると購読中の画面へ届き、解除後は届かない', async () => {
    const { saveNotice, subscribeNotice } = await restart()
    const listener = vi.fn()
    const unsubscribe = subscribeNotice(listener)
    const saved = saveNotice(INPUT)
    expect(listener).toHaveBeenLastCalledWith(saved)
    saveNotice({ ...INPUT, enabled: false })
    expect(listener).toHaveBeenLastCalledWith(null)
    unsubscribe()
    saveNotice(INPUT)
    expect(listener).toHaveBeenCalledTimes(2)
  })
})

describe('parseNoticeInput', () => {
  it('改行や連続した空白を1つの空白にまとめる', async () => {
    const { parseNoticeInput } = await restart()
    expect(parseNoticeInput({ ...INPUT, text: ' 一行目\n\n二行目　 三 ' })).toMatchObject({ text: '一行目 二行目 三' })
  })

  it('空の文章・長すぎる文章・型の違う値を拒否する', async () => {
    const { parseNoticeInput } = await restart()
    expect(parseNoticeInput({ ...INPUT, text: ' \n ' })).toContain('入力してください')
    expect(parseNoticeInput({ ...INPUT, text: 'あ'.repeat(301) })).toContain('300文字以内')
    expect(parseNoticeInput({ ...INPUT, text: 1 })).toContain('形式')
    expect(parseNoticeInput({ ...INPUT, enabled: 'true' })).toContain('形式')
    expect(parseNoticeInput({ ...INPUT, text: '', enabled: false })).toMatchObject({ text: '' })
  })
})
