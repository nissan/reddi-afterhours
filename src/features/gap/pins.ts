/**
 * Pinned stocks (issue #47, UC-018). Pure, so the store, the alert check and tests agree.
 * Alerts follow pins, so a wider board does not mean more notifications.
 */

/** The three stocks GapWatch first watched. Existing installs start with these pinned, so their alerts don't change. */
export const DEFAULT_PINS: readonly string[] = ['tesla', 'nvidia', 'apple']

const ID = /^[a-z0-9-]{1,64}$/

/** Stored pins, or the defaults when nothing usable is stored. An empty list is a real choice and is kept. */
export function parsePins(raw: string | undefined | null): string[] {
  if (raw == null) return [...DEFAULT_PINS]
  try {
    const v = JSON.parse(raw) as unknown
    if (!Array.isArray(v)) return [...DEFAULT_PINS]
    return [...new Set(v.filter((x): x is string => typeof x === 'string' && ID.test(x)))]
  } catch {
    return [...DEFAULT_PINS]
  }
}

export function togglePin(pins: readonly string[], id: string): string[] {
  return pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id]
}
