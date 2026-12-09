/**
 * Keep the board's order still while someone is using it (#65 follow-up): rows re-sort by widest
 * gap on every scan, and a row that moves under a finger sends the tap to the wrong wrapper.
 * Items keep the order they were first shown in; new items go after them in their natural order;
 * a pull to refresh re-sorts. Pure, tested off-device.
 */
export function holdOrder<T>(items: T[], key: (t: T) => string, held: readonly string[] | null): T[] {
  if (!held) return items
  const at = new Map(held.map((k, i) => [k, i]))
  return items
    .map((t, i) => ({ t, i, h: at.get(key(t)) }))
    .sort((a, b) =>
      a.h !== undefined && b.h !== undefined ? a.h - b.h : a.h !== undefined ? -1 : b.h !== undefined ? 1 : a.i - b.i,
    )
    .map(({ t }) => t)
}

/** True when the held order differs from the natural (widest-first) one, so a pull would re-sort. */
export function orderDiffers<T>(natural: T[], held: T[], key: (t: T) => string): boolean {
  return natural.some((t, i) => key(t) !== key(held[i]))
}

/** The order the board is showing: stock ids, and each stock's live wrapper mints. */
export interface HeldBoard {
  key: string
  stocks: string[]
  rows: Record<string, string[]>
}

interface BoardStockLike<R> {
  stock: { id: string }
  live: R[]
}

/** Apply a held order to the board: stocks and each stock's live rows keep their places. */
export function holdBoard<R extends { reading: { quote: { mint: string } } }, S extends BoardStockLike<R>>(
  stocks: S[],
  held: HeldBoard | null,
): S[] {
  return holdOrder(stocks, (s) => s.stock.id, held?.stocks ?? null).map((s) => ({
    ...s,
    live: holdOrder(s.live, (r) => r.reading.quote.mint, held?.rows[s.stock.id] ?? null),
  }))
}

export function snapshot<R extends { reading: { quote: { mint: string } } }>(
  key: string,
  stocks: BoardStockLike<R>[],
): HeldBoard {
  return {
    key,
    stocks: stocks.map((s) => s.stock.id),
    rows: Object.fromEntries(stocks.map((s) => [s.stock.id, s.live.map((r) => r.reading.quote.mint)])),
  }
}

/** True when a pull to refresh would change what the board shows. */
export function boardDiffers<R extends { reading: { quote: { mint: string } } }>(
  natural: BoardStockLike<R>[],
  held: BoardStockLike<R>[],
): boolean {
  if (orderDiffers(natural, held, (s) => s.stock.id)) return true
  const byId = new Map(held.map((s) => [s.stock.id, s]))
  return natural.some((s) => {
    const h = byId.get(s.stock.id)
    return !!h && orderDiffers(s.live, h.live, (r) => r.reading.quote.mint)
  })
}
