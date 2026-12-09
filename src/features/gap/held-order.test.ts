import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { boardDiffers, holdBoard, holdOrder, orderDiffers, snapshot } from './held-order.ts'

const id = (s: string) => s

describe('held board order', () => {
  it('shows the natural order until something is held', () => {
    assert.deepEqual(holdOrder(['b', 'a'], id, null), ['b', 'a'])
  })

  it('keeps rows where they were when a scan re-sorts them', () => {
    // TSLA's two wrappers swapped places between scans on 9 Dec; the held order keeps xStocks first.
    assert.deepEqual(holdOrder(['backpack', 'xstocks'], id, ['xstocks', 'backpack']), ['xstocks', 'backpack'])
  })

  it('puts new rows after the held ones, in their natural order, and drops gone ones', () => {
    assert.deepEqual(holdOrder(['n2', 'b', 'n1', 'a'], id, ['a', 'gone', 'b']), ['a', 'b', 'n2', 'n1'])
  })

  it('says when a pull would re-sort', () => {
    assert.equal(orderDiffers(['b', 'a'], ['a', 'b'], id), true)
    assert.equal(orderDiffers(['a', 'b'], ['a', 'b'], id), false)
  })

  it('holds a whole board: stocks and their wrapper rows', () => {
    const row = (mint: string) => ({ reading: { quote: { mint } } })
    const first = [
      { stock: { id: 'tesla' }, live: [row('xs'), row('bp')] },
      { stock: { id: 'tsm' }, live: [row('tsmx')] },
    ]
    const held = snapshot('0:live', first)
    const next = [
      { stock: { id: 'tsm' }, live: [row('tsmx')] },
      { stock: { id: 'tesla' }, live: [row('bp'), row('xs')] },
    ]
    const shown = holdBoard(next, held)
    assert.deepEqual(
      shown.map((s) => [s.stock.id, s.live.map((r) => r.reading.quote.mint)]),
      [
        ['tesla', ['xs', 'bp']],
        ['tsm', ['tsmx']],
      ],
    )
    assert.equal(boardDiffers(next, shown), true)
    assert.equal(boardDiffers(first, holdBoard(first, held)), false)
  })
})
