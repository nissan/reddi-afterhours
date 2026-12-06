import { useQuery } from '@tanstack/react-query'

import { gapStorage } from '@/features/gap/data-access/gap-storage'
import { parseQuotes, SAMPLE_QUOTES, type QuotesPayload } from '@/features/gap/quotes'

const CACHE_KEY = 'quotes:last'
/** The backend serves a cached board; the app never calls CoinGecko or holds its key. */
export const GAPWATCH_API_URL = process.env.EXPO_PUBLIC_GAPWATCH_API_URL ?? ''

function cached(): QuotesPayload | undefined {
  const raw = gapStorage.getString(CACHE_KEY)
  if (!raw) return undefined
  try {
    return parseQuotes(JSON.parse(raw))
  } catch {
    return undefined
  }
}

export async function fetchQuotes(): Promise<QuotesPayload> {
  if (!GAPWATCH_API_URL) return cached() ?? SAMPLE_QUOTES
  const res = await fetch(`${GAPWATCH_API_URL}/quotes`, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`Quotes request failed: ${res.status}`)
  const quotes = parseQuotes(await res.json())
  gapStorage.set(CACHE_KEY, JSON.stringify(quotes))
  return quotes
}

export function useQuotes() {
  return useQuery({
    queryFn: fetchQuotes,
    queryKey: ['gapwatch', 'quotes'],
    // The backend scans every 5 minutes; refetching faster only re-reads its cache.
    refetchInterval: 60_000,
    // Show the last good board (or the labelled sample) while loading or offline.
    placeholderData: () => cached() ?? SAMPLE_QUOTES,
  })
}
