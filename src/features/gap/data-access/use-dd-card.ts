import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { readQuote, readRunStart, type CardResult } from '@/features/gap/dd/dd-types'
import { GAPWATCH_API_URL } from '@/features/gap/data-access/use-quotes'

/** The card works only against the GapWatch backend, which calls Reddi-REDD; the APK holds no keys. */
export const DD_ENABLED = !!GAPWATCH_API_URL

async function getJson(path: string, init?: RequestInit): Promise<[number, unknown]> {
  const res = await fetch(`${GAPWATCH_API_URL}${path}`, { headers: { accept: 'application/json' }, ...init })
  return [res.status, await res.json().catch(() => null)]
}

/** The latest finished brief for a wrapper mint, validated on the device. */
export function useDdCard(mint: string, polling: boolean) {
  return useQuery({
    enabled: DD_ENABLED && !!mint,
    queryFn: async (): Promise<CardResult> => {
      const [status, body] = await getJson(`/dd-card?mint=${encodeURIComponent(mint)}`)
      // The validator (and zod) load here, on first use, never at app start.
      const { readCard } = await import('@/features/gap/dd/dd-card')
      return readCard(status, body)
    },
    queryKey: ['gapwatch', 'dd-card', mint],
    // While a requested brief runs, look again every 15 s; otherwise a brief changes rarely.
    refetchInterval: polling ? 15_000 : false,
    staleTime: 5 * 60_000,
  })
}

/** What a new brief would cost; fetched only when the user asks for one. */
export function useDdQuote(mint: string, enabled: boolean) {
  return useQuery({
    enabled: DD_ENABLED && enabled && !!mint,
    queryFn: async () => {
      const [status, body] = await getJson(`/dd-quote?mint=${encodeURIComponent(mint)}`)
      return readQuote(status, body)
    },
    queryKey: ['gapwatch', 'dd-quote', mint],
    staleTime: 60_000,
  })
}

/** Start a paid brief, after the user has seen the quote and tapped. */
export function useDdRun(mint: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const [status, body] = await getJson('/dd-run', {
        body: JSON.stringify({ mint }),
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        method: 'POST',
      })
      return readRunStart(status, body)
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['gapwatch', 'dd-card', mint] }),
  })
}
