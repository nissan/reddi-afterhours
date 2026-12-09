/**
 * Native renderers for the due-diligence card (#65): Column, Text, VerdictCard, AnswerTriad,
 * FigureTiles and CitationList from the shared catalog, in GapWatch's dark terminal style.
 * Callers pass a card that dd-card.ts has already validated; every figure shown comes from an
 * observation, with its source and time beside it.
 */
import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import { cn } from 'heroui-native/utils'

import { resolve } from '@/features/gap/catalog/contract'
import type { Card } from '@/features/gap/dd/dd-types'
import { ago } from '@/features/gap/ui/gap-format'
import { TONE_BORDER, TONE_TEXT } from '@/features/gap/ui/gap-ui-parts'
import { STATUS_LABEL, toneOfStatus } from '@/vendor/reddi-ui/board'
import type { Component } from '@/vendor/reddi-ui/components'
import { proseParts } from '@/vendor/reddi-ui/prose'
import type { Answer, Bound, DataModel, ViewObservation } from '@/vendor/reddi-ui/types'

const obsOf = (model: DataModel, b: Bound) => resolve(model, b['@path']) as ViewObservation | undefined

/** Prose with [M3] citations: the figure comes from the observation, never the text. */
function Prose({ text, model, className }: { text: string; model: DataModel; className: string }) {
  const parts = proseParts(text, (id) => model.observations[id]?.readable)
  return (
    <Text className={className}>
      {parts.map((p, i) =>
        'text' in p ? (
          p.text
        ) : (
          <Text className="font-bold tabular-nums text-neutral-900 dark:text-ink" key={`${p.id}-${i}`}>
            {p.value ?? ''}
            <Text className="text-xs font-normal text-neutral-400 dark:text-dim"> [{p.id}]</Text>
          </Text>
        ),
      )}
    </Text>
  )
}

function Verdict({ answer, model }: { answer: Answer; model: DataModel }) {
  const tone = toneOfStatus(answer.status)
  return (
    <View
      accessibilityLabel={`${answer.question} ${STATUS_LABEL[answer.status]}`}
      className={cn('gap-2 rounded-2xl border bg-white p-4 dark:bg-panel', TONE_BORDER[tone], {
        'border-amber-500 dark:border-premium': answer.status === 'caution',
      })}
    >
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 text-sm font-semibold text-neutral-900 dark:text-ink">{answer.question}</Text>
        <Text
          className={cn(
            'text-xs font-black uppercase',
            answer.status === 'caution' ? 'text-amber-600 dark:text-premium' : TONE_TEXT[tone],
          )}
        >
          {STATUS_LABEL[answer.status]}
        </Text>
      </View>
      <Prose className="text-sm text-neutral-700 dark:text-ink" model={model} text={answer.headline} />
      {answer.points.map((p, i) => (
        <Prose
          className={String(cn('text-xs text-neutral-500 dark:text-dim', { 'font-semibold': p.flag }))}
          key={i}
          model={model}
          text={`${p.flag ? '! ' : '· '}${p.text}`}
        />
      ))}
    </View>
  )
}

function Tile({ o, now }: { o: ViewObservation; now: Date }) {
  return (
    <View className="min-w-[46%] flex-1 gap-1 rounded-xl border border-neutral-200 bg-white p-3 dark:border-line dark:bg-panel">
      <Text className="text-xs text-neutral-500 dark:text-dim" numberOfLines={2}>
        {o.metric}
      </Text>
      <Text className="text-xl font-black tabular-nums text-neutral-900 dark:text-ink">{o.readable}</Text>
      <Text className="text-[10px] text-neutral-400 dark:text-dim">
        [{o.id}] · {o.coverage} · {ago(new Date(o.observedAt ?? o.retrievedAt), now)}
      </Text>
    </View>
  )
}

function Citation({ o, now }: { o: ViewObservation; now: Date }) {
  return (
    <View className="gap-0.5 border-b border-neutral-200 py-2 dark:border-line">
      <View className="flex-row justify-between gap-3">
        <Text className="flex-1 text-xs text-neutral-700 dark:text-ink">
          [{o.id}] {o.metric}
        </Text>
        <Text className="text-xs font-bold tabular-nums text-neutral-900 dark:text-ink">{o.readable}</Text>
      </View>
      <Text className="text-[10px] text-neutral-400 dark:text-dim" numberOfLines={1}>
        {o.coverage} {o.endpoint} · {ago(new Date(o.observedAt ?? o.retrievedAt), now)}
        {o.synthetic ? ' · sample' : ''}
      </Text>
    </View>
  )
}

function node(card: Card, id: string, now: Date): ReactNode {
  const c = card.components.find((x) => x.id === id) as Component | undefined
  if (!c) return null
  const m = card.model
  switch (c.component) {
    case 'Column':
      return (
        <View className="gap-3" key={c.id}>
          {c.children.map((ch) => node(card, ch, now))}
        </View>
      )
    case 'Text':
      return (
        <Text
          className={cn(
            c.variant === 'heading'
              ? 'text-lg font-bold text-neutral-900 dark:text-ink'
              : c.variant === 'caption'
                ? 'text-xs text-neutral-500 dark:text-dim'
                : 'text-sm text-neutral-700 dark:text-ink',
          )}
          key={c.id}
        >
          {c.text}
        </Text>
      )
    case 'VerdictCard': {
      const a = resolve(m, c.answer['@path']) as Answer | undefined
      return a ? <Verdict answer={a} key={c.id} model={m} /> : null
    }
    case 'AnswerTriad': {
      const as = resolve(m, c.answers['@path']) as Partial<Record<Answer['key'], Answer>> | undefined
      return (
        <View className="gap-3" key={c.id}>
          {(['market', 'liquidity', 'safety'] as const).map((k) =>
            as?.[k] ? <Verdict answer={as[k]} key={k} model={m} /> : null,
          )}
        </View>
      )
    }
    case 'FigureTiles':
      return (
        <View className="flex-row flex-wrap gap-2" key={c.id}>
          {c.items.map((b, i) => {
            const o = obsOf(m, b)
            return o ? <Tile key={`${o.id}-${i}`} now={now} o={o} /> : null
          })}
        </View>
      )
    case 'CitationList':
      return (
        <View key={c.id}>
          {c.items.map((b, i) => {
            const o = obsOf(m, b)
            return o ? <Citation key={`${o.id}-${i}`} now={now} o={o} /> : null
          })}
        </View>
      )
    default:
      return null
  }
}

/** Draw a card that dd-card.ts accepted. */
export function DdCardView({ card, now = new Date() }: { card: Card; now?: Date }) {
  return <>{node(card, 'root', now)}</>
}
