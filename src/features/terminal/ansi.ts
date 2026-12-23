/**
 * Small terminal text model: keeps color codes (SGR) in the buffer, drops
 * other control sequences, and splits the buffer into styled runs.
 */
const MAX_BUFFER = 40000
const ESC = '\u001b'

export interface Run {
  text: string
  /** Palette index 0-15, or a hex color */
  fg?: number | string
  bg?: number | string
  bold?: boolean
  dim?: boolean
  underline?: boolean
  inverse?: boolean
}

/** Adds shell output to the buffer. Sequences split across chunks are joined first. */
export function applyOutput(prev: string, chunk: string): string {
  const cut = prev.slice(-256).match(/\u001b(?:\[[0-9;:?]*|\][^\u0007\u001b]*|[()])?$/)
  let raw = chunk
  let out = prev
  if (cut) {
    out = prev.slice(0, prev.length - cut[0].length)
    raw = cut[0] + chunk
  }
  // A full clear ("clear", ctrl+L) starts over.
  const clear = Math.max(raw.lastIndexOf(`${ESC}[2J`), raw.lastIndexOf(`${ESC}[3J`))
  if (clear >= 0) {
    out = ''
    raw = raw.slice(clear + 4)
  }
  raw = raw
    .replace(/\u001b\[[0-9;:<=>?]*[ -/]*[@-ln-~]/g, '')
    .replace(/\u001b\[[<=>?][0-9;:]*m/g, '')
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b[()][0-9A-Za-z]/g, '')
    .replace(/\u001b[=>78MDEHc]/g, '')
    .replace(/\r/g, '')
    .replace(/\u0007/g, '')
  const parts = raw.split('\b')
  out += parts[0]
  for (let i = 1; i < parts.length; i += 1) {
    const tail = out.slice(-80).replace(/[^\n]((?:\u001b\[[0-9;:]*m)*)$/, '$1')
    out = out.slice(0, -80) + tail + parts[i]
  }
  if (out.length > MAX_BUFFER) {
    const from = out.length - MAX_BUFFER
    const line = out.indexOf('\n', from)
    out = out.slice(line >= 0 ? line + 1 : from)
  }
  return out
}

const LEVELS = [0, 95, 135, 175, 215, 255]
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.min(255, v || 0).toString(16).padStart(2, '0')).join('')}`

function color256(n: number): number | string {
  if (n < 16) return n
  if (n >= 232) return hex(8 + (n - 232) * 10, 8 + (n - 232) * 10, 8 + (n - 232) * 10)
  const c = n - 16
  return hex(LEVELS[Math.floor(c / 36)], LEVELS[Math.floor(c / 6) % 6], LEVELS[c % 6])
}

function applySgr(style: Omit<Run, 'text'>, params: string): Omit<Run, 'text'> {
  const codes = params.split(/[;:]/).map((c) => Number(c) || 0)
  let s = { ...style }
  for (let i = 0; i < codes.length; i += 1) {
    const c = codes[i]
    if (c === 0) s = {}
    else if (c === 1) s.bold = true
    else if (c === 2) s.dim = true
    else if (c === 4) s.underline = true
    else if (c === 7) s.inverse = true
    else if (c === 22) s.bold = s.dim = undefined
    else if (c === 24) s.underline = undefined
    else if (c === 27) s.inverse = undefined
    else if (c >= 30 && c <= 37) s.fg = c - 30
    else if (c >= 90 && c <= 97) s.fg = c - 82
    else if (c === 39) s.fg = undefined
    else if (c >= 40 && c <= 47) s.bg = c - 40
    else if (c >= 100 && c <= 107) s.bg = c - 92
    else if (c === 49) s.bg = undefined
    else if (c === 38 || c === 48) {
      let value: number | string | undefined
      if (codes[i + 1] === 5) {
        value = color256(codes[i + 2] ?? 0)
        i += 2
      } else if (codes[i + 1] === 2) {
        value = hex(codes[i + 2], codes[i + 3], codes[i + 4])
        i += 4
      }
      if (c === 38) s.fg = value
      else s.bg = value
    }
  }
  return s
}

export function parseRuns(buffer: string): Run[] {
  const runs: Run[] = []
  let style: Omit<Run, 'text'> = {}
  const push = (text: string) => {
    const clean = text.replace(/\u001b(?:\[[0-9;:?]*|\][^\u0007]*)?/g, '')
    if (clean) runs.push({ text: clean, ...style })
  }
  const re = /\u001b\[([0-9;:]*)m/g
  let last = 0
  for (let m = re.exec(buffer); m; m = re.exec(buffer)) {
    if (m.index > last) push(buffer.slice(last, m.index))
    style = applySgr(style, m[1])
    last = m.index + m[0].length
  }
  push(buffer.slice(last))
  return runs
}

export const plainText = (buffer: string) => parseRuns(buffer).map((r) => r.text).join('')
