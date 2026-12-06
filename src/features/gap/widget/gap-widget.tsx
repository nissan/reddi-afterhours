'use no memo'

import { FlexWidget, TextWidget } from 'react-native-android-widget'

import { ageLabel, type WidestSummary } from '@/features/gap/widest'

const ISSUER: Record<string, string> = {
  xstocks: 'xStocks',
  ondo: 'Ondo',
  backpack: 'Backpack',
  securitize: 'Securitize',
}

function color(gapPct: number): `#${string}` {
  const a = Math.abs(gapPct)
  if (a >= 3) return '#DC2626'
  if (a >= 1) return '#D97706'
  return '#059669'
}

/** Home-screen widget: the 3 widest gaps and the board's age. Tapping opens the board. */
export function GapWidget({ summary }: { summary: WidestSummary | null }) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        backgroundColor: '#0B0B0F',
        borderRadius: 20,
        flexDirection: 'column',
        height: 'match_parent',
        padding: 12,
        width: 'match_parent',
      }}
    >
      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        <TextWidget style={{ color: '#FFFFFF', fontSize: 14, fontWeight: 'bold' }} text="GapWatch" />
        <TextWidget
          style={{ color: '#9CA3AF', fontSize: 11 }}
          text={
            summary
              ? `${summary.origin === 'sample' ? 'Sample · ' : ''}${ageLabel(summary.ageMin)}`
              : 'Open the app once'
          }
        />
      </FlexWidget>
      {(summary?.rows ?? []).map((r) => (
        <FlexWidget
          key={`${r.symbol}-${r.issuer}`}
          style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, width: 'match_parent' }}
        >
          <TextWidget
            style={{ color: '#E5E7EB', fontSize: 13 }}
            text={`${r.ticker} · ${r.symbol} (${ISSUER[r.issuer] ?? r.issuer})`}
          />
          <TextWidget
            style={{ color: color(r.gapPct), fontSize: 13, fontWeight: 'bold' }}
            text={`${r.gapPct >= 0 ? '+' : ''}${r.gapPct.toFixed(2)}%`}
          />
        </FlexWidget>
      ))}
      {summary && summary.rows.length === 0 ? (
        <TextWidget style={{ color: '#9CA3AF', fontSize: 12, marginTop: 6 }} text="No trusted gaps right now" />
      ) : null}
      <TextWidget style={{ color: '#6B7280', fontSize: 10, marginTop: 6 }} text="Data provided by CoinGecko" />
    </FlexWidget>
  )
}
