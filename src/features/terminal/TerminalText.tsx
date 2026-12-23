import React, { memo, useMemo } from 'react'
import { Text } from 'react-native'
import { useTheme } from '../../theme/useTheme'
import { font } from '../../theme/tokens'
import { parseRuns } from './ansi'

/** Shell output with ANSI colors from the current terminal theme. */
export const TerminalText = memo(function TerminalText({ buffer, fontSize }: { buffer: string; fontSize: number }) {
  const p = useTheme()
  const runs = useMemo(() => parseRuns(buffer), [buffer])
  const color = (c: number | string | undefined) => (typeof c === 'number' ? p.terminalAnsi[c] : c)
  return (
    <Text selectable style={{ fontFamily: font.mono, fontSize, lineHeight: Math.round(fontSize * 1.45), color: p.terminalText }}>
      {runs.map((r, i) => {
        const bright = r.bold && typeof r.fg === 'number' && r.fg < 8 ? r.fg + 8 : r.fg
        const fg = color(bright) ?? p.terminalText
        const bg = color(r.bg)
        const plain = !r.bold && !r.dim && !r.underline && !r.inverse && r.fg === undefined && !bg
        if (plain) return r.text
        return (
          <Text
            key={i}
            style={{
              color: r.inverse ? bg ?? p.terminalBg : r.dim ? p.terminalMuted : fg,
              backgroundColor: r.inverse ? fg : bg,
              fontFamily: r.bold ? font.monoMedium : font.mono,
              textDecorationLine: r.underline ? 'underline' : undefined,
            }}
          >
            {r.text}
          </Text>
        )
      })}
    </Text>
  )
})
