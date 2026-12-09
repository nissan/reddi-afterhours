/**
 * GapWatch's board helpers, moved in unchanged from reddi-afterhours
 * src/features/gap/board-view.ts (9 Dec) so web and native draw gaps the same way.
 * Types are structural so neither app's engine has to be imported.
 */
import type { AnswerStatus, Tone } from "./types.ts";

export type { Tone };

/** The parts of GapWatch's GapReading these helpers read. */
export interface GapReadingLike {
  state: string;
  /** Fractional gap, e.g. 0.031 for +3.1%; null when there is no price. */
  gap: number | null;
}

export interface SignalLike {
  kind: "risk" | "buy-in";
}

export type FairValueBandLike = { kind: "pct-below"; pct: number } | { kind: "usd"; maxUsd: number };

export interface ThresholdsLike {
  riskPct: number;
  band: FairValueBandLike;
}

export function toneOf(reading: GapReadingLike, signals: SignalLike[]): Tone {
  if (signals.some((s) => s.kind === "risk")) return "risk";
  if (signals.some((s) => s.kind === "buy-in")) return "band";
  if (reading.state !== "ok" || reading.gap === null) return "idle";
  return reading.gap > 0 ? "premium" : "discount";
}

export type SessionTone = "open" | "extended" | "closed";

export function sessionTone(session: string): SessionTone {
  if (session === "regular") return "open";
  if (session === "pre" || session === "after") return "extended";
  return "closed";
}

export interface BarGeometry {
  /** Marker position, 0..1 across the bar; 0.5 is the share price. */
  marker: number;
  /** Risk band edges either side of the centre, 0..1. */
  riskLow: number;
  riskHigh: number;
  /** Fair-value band edge below the centre, 0..1. */
  bandLow: number;
  /** Half-width of the bar, in percent. */
  scalePct: number;
  /** The gap is beyond the bar's scale. */
  clipped: boolean;
}

/** A bar centred on the share price, wide enough to show the risk band with room to spare. */
export function barGeometry(gap: number, thresholds: ThresholdsLike): BarGeometry {
  const bandPct = thresholds.band.kind === "pct-below" ? thresholds.band.pct : 0;
  const scalePct = Math.max(thresholds.riskPct * 1.6, bandPct * 1.6, 2);
  const at = (pct: number) => 0.5 + Math.max(-1, Math.min(1, pct / scalePct)) / 2;
  const pct = gap * 100;
  return {
    marker: at(pct),
    riskLow: at(-thresholds.riskPct),
    riskHigh: at(thresholds.riskPct),
    bandLow: at(-bandPct),
    scalePct,
    clipped: Math.abs(pct) > scalePct,
  };
}

/** The catalog's flat thresholds ({riskPct, bandPct}) as barGeometry's input. */
export function thresholdsOf(t: { riskPct: number; bandPct: number }): ThresholdsLike {
  return { riskPct: t.riskPct, band: { kind: "pct-below", pct: t.bandPct } };
}

export interface RowLike<R extends GapReadingLike = GapReadingLike> {
  reading: R;
}

/** Live rows get full cards; rows without a usable price fold into one line per stock. */
export function splitRows<T extends RowLike>(rows: T[]): { live: T[]; folded: T[] } {
  const live: T[] = [];
  const folded: T[] = [];
  for (const r of rows) (r.reading.state === "ok" && r.reading.gap !== null ? live : folded).push(r);
  live.sort((a, b) => Math.abs(b.reading.gap ?? 0) - Math.abs(a.reading.gap ?? 0));
  return { live, folded };
}

export const STATUS_LABEL: Record<AnswerStatus, string> = { clear: "Clear", caution: "Caution", unknown: "Unknown" };

/** An answer's status in GapWatch's palette: caution reads as risk, clear as a calm discount tone, unknown as idle. */
export function toneOfStatus(status: AnswerStatus): Tone {
  return status === "caution" ? "risk" : status === "clear" ? "discount" : "idle";
}
