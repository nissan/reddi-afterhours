/**
 * Figures for reading, moved unchanged from Reddi-REDD src/format.ts (#58): the page shows
 * "$684.9M" and "64.7%"; the citation behind it keeps the exact value.
 * (readableText stays in Reddi-REDD because it depends on the claim checker.)
 */
export type ObservationValue = number | string | boolean | null;

const SUFFIX: Array<[number, string]> = [
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

/** Trim trailing zeros after a decimal point: 1.50 -> 1.5, 2.0 -> 2. */
function trim(s: string): string {
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/** A number with thousands separators and at most `digits` decimals. */
function grouped(n: number, digits: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** Compact magnitude: 684887944 -> 684.9M, 1421195.76 -> 1.42M, 55952 -> 56K. */
export function compact(n: number): string {
  const abs = Math.abs(n);
  for (const [size, s] of SUFFIX) {
    if (abs >= size) {
      const v = n / size;
      const digits = Math.abs(v) >= 100 ? 1 : 2;
      return `${trim(v.toFixed(digits))}${s}`;
    }
  }
  return grouped(n, 2);
}

/** A price: four significant figures below $1, two decimals up to $1,000, compact above. */
function price(n: number): string {
  const abs = Math.abs(n);
  if (abs === 0) return "$0";
  if (abs < 1) return `$${trim(n.toPrecision(4))}`;
  if (abs < 1000) return `$${n.toFixed(2)}`;
  return `$${compact(n)}`;
}

/**
 * Format a value in its unit for reading. `metric` lets prices keep their
 * cents ("$0.2097") while totals compact ("$696.1M").
 */
export function readable(value: ObservationValue, unit: string, metric = ""): string {
  if (value === null) return "unavailable";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") {
    if (unit === "authority") return value === "none" ? "none set" : value === "live" ? "set" : `set (${value.slice(0, 4)}…${value.slice(-4)})`;
    return value;
  }
  if (!Number.isFinite(value)) return String(value);
  switch (unit) {
    case "USD":
      return /price/.test(metric) ? price(value) : `${value < 0 ? "-" : ""}$${compact(Math.abs(value))}`;
    case "percent":
      return `${trim(value.toFixed(Math.abs(value) >= 10 ? 1 : 2))}%`;
    case "count":
      return grouped(Math.round(value), 0);
    case "score/100":
      return `${trim(value.toFixed(1))}/100`;
    default: {
      const scale = /\/(\d+)$/.exec(unit);
      if (scale) return `${trim(value.toFixed(1))}/${scale[1]}`;
      return `${grouped(value, 4)} ${unit}`;
    }
  }
}

