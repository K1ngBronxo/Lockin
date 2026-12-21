import React, { useMemo, useState } from 'react'
import { View, type LayoutChangeEvent } from 'react-native'
import Svg, { Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg'
import { useTheme } from '../../theme/useTheme'
import { font } from '../../theme/tokens'

export interface Series {
  values: number[]
  /** 'lead' gets the accent and an area fill; 'quiet' is a thin neutral line */
  role: 'lead' | 'quiet'
}

function buildPath(values: number[], w: number, h: number, max: number, capacity: number) {
  if (values.length < 2 || w <= 0) return ''
  const step = w / (capacity - 1)
  const offset = (capacity - values.length) * step
  const pts = values.map((v, i) => [offset + i * step, h - (Math.max(0, Math.min(max, v)) / max) * h] as const)
  // Monotone-ish smoothing with short cubic handles
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const cx = (x0 + x1) / 2
    d += ` C${cx.toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`
  }
  return d
}

/** Percent trace chart on a muted grid with mono labels. */
export function TraceChart({ series, height = 200, capacity = 60, max = 100 }: { series: Series[]; height?: number; capacity?: number; max?: number }) {
  const p = useTheme()
  const [width, setWidth] = useState(0)
  const labelW = 28
  const plotW = Math.max(0, width - labelW)
  const padTop = 8
  const plotH = height - padTop - 4

  const paths = useMemo(
    () => series.map((s) => ({ ...s, d: buildPath(s.values.slice(-capacity), plotW, plotH, max, capacity) })),
    [series, plotW, plotH, max, capacity],
  )
  const lead = paths.find((s) => s.role === 'lead')
  const leadVals = lead?.values.slice(-capacity) ?? []
  const area = lead && lead.d && leadVals.length > 1 ? `${lead.d} L${plotW.toFixed(1)},${plotH} L${(((capacity - leadVals.length) * plotW) / (capacity - 1)).toFixed(1)},${plotH} Z` : ''

  return (
    <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="leadFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={p.accent} stopOpacity={0.22} />
              <Stop offset="1" stopColor={p.accent} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {[0, 25, 50, 75, 100].map((g) => {
            const y = padTop + plotH - (g / 100) * plotH
            return (
              <React.Fragment key={g}>
                <Line x1={labelW} x2={width} y1={y} y2={y} stroke={p.chartGrid} strokeWidth={1} />
                {g % 50 === 0 ? (
                  <SvgText x={0} y={y + 4} fill={p.textMuted} fontSize={10} fontFamily={font.mono}>
                    {g}
                  </SvgText>
                ) : null}
              </React.Fragment>
            )
          })}
          <Svg x={labelW} y={padTop} width={plotW} height={plotH} viewBox={`0 0 ${plotW} ${plotH}`}>
            {area ? <Path d={area} fill="url(#leadFill)" /> : null}
            {paths
              .filter((s) => s.role === 'quiet')
              .map((s, i) => (
                <Path key={`q${i}`} d={s.d} stroke={p.chartNeutral} strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              ))}
            {lead ? <Path d={lead.d} stroke={p.accent} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
          </Svg>
        </Svg>
      ) : null}
    </View>
  )
}
