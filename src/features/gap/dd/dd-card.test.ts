import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { CATALOG_ID, toMessages, type Component, type DataModel } from '../../../vendor/reddi-ui/index.ts'
import { isMint, readCard, readQuote, readRunStart } from './dd-card.ts'

const obs = (id: string, exact: string) => ({
  id,
  metric: id,
  exact,
  readable: exact,
  unit: 'USD',
  coverage: 'CoinGecko',
  endpoint: '/onchain/networks/solana/tokens/x',
  query: '',
  pointer: '/data',
  retrievedAt: '2026-12-09T00:00:00Z',
  digest: 'sha256:00',
  synthetic: true,
})
const answer = (key: 'market' | 'liquidity' | 'safety', status: 'clear' | 'caution' | 'unknown', id: string) => ({
  key,
  question: `${key}?`,
  status,
  headline: `See [${id}]`,
  points: [{ text: `Figure [${id}]`, ids: [id], flag: status === 'caution' }],
})
const model = (): DataModel => ({
  observations: { price: obs('price', '412.5'), pool: obs('pool', '250000'), top10: obs('top10', '64.7') },
  answers: {
    market: answer('market', 'clear', 'price'),
    liquidity: answer('liquidity', 'clear', 'pool'),
    safety: answer('safety', 'caution', 'top10'),
  },
})
const components = (): Component[] => [
  { id: 'root', component: 'Column', children: ['note', 'market', 'liquidity', 'safety', 'tiles', 'cites'] },
  { id: 'note', component: 'Text', text: 'Token due diligence on this wrapper', variant: 'caption' },
  { id: 'market', component: 'VerdictCard', answer: { '@path': '/answers/market' } },
  { id: 'liquidity', component: 'VerdictCard', answer: { '@path': '/answers/liquidity' } },
  { id: 'safety', component: 'VerdictCard', answer: { '@path': '/answers/safety' } },
  {
    id: 'tiles',
    component: 'FigureTiles',
    items: [{ '@path': '/observations/top10' }, { '@path': '/observations/pool' }],
  },
  { id: 'cites', component: 'CitationList', items: [{ '@path': '/observations/price' }] },
]
const reply = (c = components(), m = model()) => ({
  runId: 'run-1',
  startedAt: '2026-12-09T00:00:00Z',
  synthetic: true,
  catalogId: CATALOG_ID,
  messages: toMessages('card', c, m, { runId: 'run-1' }),
})

describe('due-diligence card (#65)', () => {
  it('a valid card is drawn (SC-022-01)', () => {
    const r = readCard(200, reply())
    assert.equal(r.kind, 'card', JSON.stringify(r))
    if (r.kind !== 'card') return
    assert.equal(r.card.runId, 'run-1')
    assert.equal(r.card.components.length, 7)
    assert.ok(r.card.model.observations.top10)
    assert.equal(r.card.synthetic, true)
  })

  it("Reddi-REDD's recorded JUP card is drawn as sent", () => {
    const sample = JSON.parse(readFileSync('fixtures/dd/card-sample-jup.json', 'utf8'))
    const r = readCard(200, sample)
    assert.equal(r.kind, 'card', JSON.stringify(r))
    if (r.kind !== 'card') return
    assert.deepEqual(
      r.card.components.map((c) => c.component),
      ['Column', 'Text', 'VerdictCard', 'VerdictCard', 'VerdictCard', 'FigureTiles', 'CitationList'],
    )
  })

  it('no brief yet is not an error', () => {
    assert.deepEqual(readCard(404, { error: 'no_brief' }), { kind: 'none' })
  })

  // SC-022-02: each of these draws nothing.
  const refused: [string, () => [number, unknown]][] = [
    ['server error', () => [500, {}]],
    ['refused by the server', () => [422, { error: 'invalid' }]],
    ['not JSON object', () => [200, 'hello']],
    ['wrong catalog', () => [200, { ...reply(), catalogId: 'https://example.com/other.json' }]],
    ['not A2UI 1.0', () => [200, { ...reply(), messages: [{ version: '0.9' }] }]],
    ['no runId', () => [200, { ...reply(), runId: '' }]],
    [
      'a component GapWatch does not draw',
      () => {
        const c = components()
        ;(c[0] as { children: string[] }).children.push('pay')
        c.push({ id: 'pay', component: 'PaymentSteps', payments: { '@path': '/payments' } } as Component)
        const m = { ...model(), payments: { charges: [] } } as unknown as DataModel
        return [200, reply(c, m)]
      },
    ],
    [
      'a figure written as a literal',
      () => {
        const c = components()
        c[5] = { id: 'tiles', component: 'FigureTiles', items: [412.5] } as unknown as Component
        return [200, reply(c)]
      },
    ],
    [
      'an observation the reply does not carry',
      () => {
        const r = reply()
        const dm = r.messages[2] as { updateDataModel: { value: DataModel } }
        delete dm.updateDataModel.value.observations.top10
        return [200, r]
      },
    ],
    [
      'a number stated in text',
      () => {
        const c = components()
        c[1] = { id: 'note', component: 'Text', text: 'Top holders own 65%', variant: 'caption' }
        return [200, reply(c)]
      },
    ],
    [
      'two surfaces',
      () => {
        const r = reply()
        return [
          200,
          {
            ...r,
            messages: [...r.messages, { version: '1.0', createSurface: { surfaceId: 'x', catalogId: CATALOG_ID } }],
          },
        ]
      },
    ],
  ]
  for (const [name, make] of refused)
    it(`refuses: ${name} (SC-022-02)`, () => {
      const [status, body] = make()
      const r = readCard(status, body)
      assert.equal(r.kind, 'invalid', name)
    })

  it('accepts only Solana mints', () => {
    assert.ok(isMint('XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'))
    assert.ok(!isMint('not a mint'))
    assert.ok(!isMint('0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl'))
  })
})

describe('paid brief path (#65, SC-022-03)', () => {
  it('reads a quote and refuses a malformed one', () => {
    assert.deepEqual(readQuote(200, { quoteUsdc: '0.001599', lockUsdc: 'about 0.08', asset: { symbol: 'TSLAx' } }), {
      quoteUsdc: '0.001599',
      symbol: 'TSLAx',
      lockUsdc: 'about 0.08',
    })
    assert.equal(readQuote(200, { quoteUsdc: 'free!' }), null)
    assert.equal(readQuote(404, { error: 'no candidate' }), null)
  })

  it('says when paid runs are off or refused', () => {
    assert.deepEqual(readRunStart(202, {}), { kind: 'started' })
    assert.deepEqual(readRunStart(403, { error: 'paid_runs_off' }), { kind: 'off' })
    assert.deepEqual(readRunStart(409, { error: 'over_cap' }), { kind: 'refused', reason: 'over the spending cap' })
    assert.equal(readRunStart(502, {}).kind, 'refused')
  })
})
