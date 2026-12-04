import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './clipboard'

// テスト環境(node)にはDOMが無いため、copyText が使う分だけの偽物を用意する。
function fakeDocument(execResult: boolean | 'throw') {
  const appended: unknown[] = []
  const textarea = {
    value: '',
    style: {} as Record<string, string>,
    setAttribute: vi.fn(),
    select: vi.fn(),
    setSelectionRange: vi.fn(),
  }
  const doc = {
    activeElement: { focus: vi.fn() },
    body: {
      appendChild: vi.fn((el: unknown) => appended.push(el)),
      removeChild: vi.fn((el: unknown) => appended.splice(appended.indexOf(el), 1)),
    },
    createElement: vi.fn(() => textarea),
    execCommand: vi.fn(() => {
      if (execResult === 'throw') throw new Error('not allowed')
      return execResult
    }),
  }
  return { doc, textarea, appended }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('copyText', () => {
  it('セキュアコンテキストでは navigator.clipboard を使う', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const { doc } = fakeDocument(true)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('document', doc)

    await expect(copyText('hello')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('hello')
    expect(doc.execCommand).not.toHaveBeenCalled()
  })

  it('http で開いたページ(clipboard が無い)では textarea を選択してコピーし、後片付けする', async () => {
    const { doc, textarea, appended } = fakeDocument(true)
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('isSecureContext', false)
    vi.stubGlobal('document', doc)

    await expect(copyText('講師からのプロンプト')).resolves.toBe(true)
    expect(textarea.value).toBe('講師からのプロンプト')
    expect(textarea.select).toHaveBeenCalled()
    expect(doc.execCommand).toHaveBeenCalledWith('copy')
    expect(appended).toHaveLength(0)
    expect(doc.activeElement.focus).toHaveBeenCalled()
  })

  it('clipboard.writeText が拒否されたら textarea の方法に切り替える', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    const { doc } = fakeDocument(true)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('document', doc)

    await expect(copyText('x')).resolves.toBe(true)
    expect(doc.execCommand).toHaveBeenCalledWith('copy')
  })

  it('どちらの方法でもコピーできなければ false を返す', async () => {
    const { doc, appended } = fakeDocument('throw')
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('isSecureContext', false)
    vi.stubGlobal('document', doc)

    await expect(copyText('x')).resolves.toBe(false)
    expect(appended).toHaveLength(0)
  })
})
