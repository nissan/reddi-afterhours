'use no memo'

import { FlexWidget, TextWidget } from 'react-native-android-widget'

import { ageLabel, type WidestSummary } from '@/features/gap/widest'

const ISSUER: Record<string, string> = {
  xstocks: 'xStocks',
  ondo: 'Ondo',
  backpack: 'Backpack',
  securitize: 'Securitize',
}

// The app's dark palette: amber over the share price, sky under it, red past the default 3% risk line.
function color(gapPct: number): `#${string}` {
  if (Math.abs(gapPct) >= 3) return '#FF5C7A'
  return gapPct >= 0 ? '#F5A524' : '#7DD3FC'
}

/** Home-screen widget: the 3 widest gaps and the board's age. Tapping opens the board. */
export function GapWidget({ summary }: { summary: WidestSummary | null }) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        backgroundColor: '#0B0E1A',
        borderRadius: 20,
        flexDirection: 'column',
        height: 'match_parent',
        padding: 12,
        width: 'match_parent',
      }}
    >
      <FlexWidget
        style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, width: 'match_parent' }}
      >
        <TextWidget style={{ color: '#E8ECF5', fontSize: 15, fontWeight: 'bold' }} text="GapWatch" />
        <TextWidget
          style={{ color: '#8A93AD', fontSize: 11 }}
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
          style={{
            alignItems: 'center',
            flex: 1,
            flexDirection: 'row',
            justifyContent: 'space-between',
            width: 'match_parent',
          }}
        >
          <FlexWidget style={{ alignItems: 'center', flexDirection: 'row' }}>
            <TextWidget style={{ color: '#E8ECF5', fontSize: 14, fontWeight: 'bold' }} text={r.ticker} />
            <TextWidget style={{ color: '#8A93AD', fontSize: 12, marginLeft: 6 }} text={ISSUER[r.issuer] ?? r.issuer} />
          </FlexWidget>
          <TextWidget
            style={{ color: color(r.gapPct), fontSize: 15, fontWeight: 'bold' }}
            text={`${r.gapPct >= 0 ? '+' : ''}${r.gapPct.toFixed(2)}%`}
          />
        </FlexWidget>
      ))}
      {summary && summary.rows.length === 0 ? (
        <TextWidget style={{ color: '#9CA3AF', fontSize: 12, marginTop: 6 }} text="No trusted gaps right now" />
      ) : null}
      <TextWidget style={{ color: '#5B6584', fontSize: 10, marginTop: 4 }} text="Data provided by CoinGecko" />
    </FlexWidget>
  )
}
