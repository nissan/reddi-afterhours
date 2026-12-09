/**
 * The data a catalog component reads. Components never carry figures themselves: they point
 * into this model with {"@path": ...}, and the host builds the model from stored evidence
 * (Reddi-REDD's stored brief, GapWatch's priced board). Shapes match Reddi-REDD src/view.ts
 * and src/answers.ts as of 9 Dec 2026, so either app can fill them without translation.
 */

export type AnswerStatus = "clear" | "caution" | "unknown";

export interface AnswerPoint {
  text: string;
  /** Observations this point rests on. */
  ids: string[];
  /** True when this point is why the status is not "clear". */
  flag?: boolean;
}

export interface Answer {
  key: "market" | "liquidity" | "safety";
  question: string;
  status: AnswerStatus;
  /** One line: the figures a reader wants first. */
  headline: string;
  points: AnswerPoint[];
}

export interface ViewObservation {
  id: string;
  metric: string;
  /** Exact value as stored, for the citation. */
  exact: string;
  /** Rounded for reading. */
  readable: string;
  unit: string;
  coverage: string;
  endpoint: string;
  query: string;
  pointer: string;
  retrievedAt: string;
  observedAt?: string;
  digest: string;
  synthetic: boolean;
  derivation?: string;
  note?: string;
  /** x402 data purchase, when this response was bought per call. */
  payment?: { amountUsdc: string; network: string; transaction?: string; explorer?: string };
}

export interface ViewClaim {
  id: string;
  written: string;
  observed: string;
  ok: boolean;
}

export interface ViewSentence {
  text: string;
  /** Observation IDs cited, in order. */
  ids: string[];
  status: "ok" | "withheld";
  /** The checker's reasons, when withheld. Never hidden. */
  reasons: string[];
  claims: ViewClaim[];
  /** Original text before figures were rounded for reading. */
  original?: string;
}

export interface ViewSection {
  role: string;
  title: string;
  sentences: ViewSentence[];
  passed: number;
  withheld: number;
}

export interface ViewCharge {
  role: string;
  provider: string;
  status: number;
  inputTokens: number;
  outputTokens: number;
  costUsdc: string;
  /** The server's verdict when the run happened. The browser re-checks the signature itself. */
  serverVerified: boolean;
  /** Canonical receipt bytes the provider signed, and the signature, for in-browser verification. */
  receipt?: { canonical: string; signature: string; providerId: string };
}

export interface ViewPayments {
  network: string;
  cluster: string;
  budget: string;
  openSignature: string;
  closeSignature?: string;
  lockedUsdc: string;
  currency: string;
  charges: ViewCharge[];
}

export interface ViewSummary {
  status: "ok" | "withheld";
  sentences: ViewSentence[];
  openQuestions: ViewSentence[];
  reasons: string[];
}

export interface ViewCost {
  specialistsUsdc: string;
  dataUsdc: string;
  totalUsdc: string;
}

export interface ViewChecker {
  passed: number;
  withheld: number;
}

export interface ViewAsset {
  name: string;
  symbol: string;
  mint: string;
}

/** The finished brief as Reddi-REDD's page shows it (src/view.ts BriefView). */
export interface BriefView {
  asset: ViewAsset;
  synthetic: boolean;
  answers: Answer[];
  summary?: ViewSummary;
  sections: ViewSection[];
  observations: Record<string, ViewObservation>;
  pools: Array<{ name: string; dex: string; side: string; reserve: string }>;
  decisions: string[];
  quoteUsdc: string;
  payments?: ViewPayments;
  cost: ViewCost;
  checker: ViewChecker;
}

// ---- GapWatch shapes (agreed with the #64 thread, 9 Dec) ----

/** Meaning, not direction: a premium is paying over, a discount inside your band is the interesting case. */
export type Tone = "risk" | "band" | "premium" | "discount" | "idle";
export type IssuerId = "xstocks" | "ondo" | "backpack" | "securitize";

export interface Bound {
  "@path": string;
}

export interface WrapperRowData {
  issuer: IssuerId;
  issuerName: string;
  symbol: string;
  tokenImage?: string;
  issuerImage?: string;
  tone: Tone;
  /** Fractional gap to the share, bound to an observation (unit "fraction"). */
  gap: Bound | null;
  price: Bound | null;
  pool: Bound | null;
  signals: Array<{ kind: "risk" | "buy-in"; label: string }>;
  redemption: "open" | "closed" | "unknown";
  redemptionLabel: string;
  redeemers: string;
}

export interface WrapperStockData {
  ticker: string;
  name: string;
  image?: string;
  thresholds: { riskPct: number; bandPct: number };
  rows: WrapperRowData[];
}

export interface TimelineEntry {
  label: string;
  /** ISO time the step happened. */
  at: string;
  /** Observations or receipts the step produced. */
  ids?: string[];
  /** Explorer link for an on-chain step. */
  href?: string;
}

/**
 * Everything a surface can bind to. Only `observations` is required: a figure is always an
 * observation. Hosts fill the keys their components read; validation refuses a path that
 * names nothing here.
 */
export interface DataModel {
  asset?: ViewAsset;
  synthetic?: boolean;
  answers?: Partial<Record<Answer["key"], Answer>>;
  observations: Record<string, ViewObservation>;
  summary?: ViewSummary;
  /** Specialist sections by role (market, liquidity, safety, ...). */
  sections?: Record<string, ViewSection>;
  payments?: ViewPayments;
  cost?: ViewCost;
  checker?: ViewChecker;
  pools?: BriefView["pools"];
  decisions?: string[];
  quoteUsdc?: string;
  /** GapWatch boards by ticker. */
  wrappers?: Record<string, WrapperStockData>;
  timeline?: TimelineEntry[];
}

/** Reddi-REDD's BriefView as a data model: answers and sections keyed for {"@path"} binding. */
export function dataModelOfBrief(view: BriefView): DataModel {
  return {
    asset: view.asset,
    synthetic: view.synthetic,
    answers: Object.fromEntries(view.answers.map((a) => [a.key, a])) as DataModel["answers"],
    observations: view.observations,
    ...(view.summary ? { summary: view.summary } : {}),
    sections: Object.fromEntries(view.sections.map((s) => [s.role, s])),
    ...(view.payments ? { payments: view.payments } : {}),
    cost: view.cost,
    checker: view.checker,
    pools: view.pools,
    decisions: view.decisions,
    quoteUsdc: view.quoteUsdc,
  };
}

/** Back from a data model to the brief view the full-brief component draws. Missing parts are empty. */
export function briefOfModel(m: DataModel): BriefView {
  const order: Answer["key"][] = ["market", "liquidity", "safety"];
  return {
    asset: m.asset ?? { name: "", symbol: "", mint: "" },
    synthetic: m.synthetic ?? false,
    answers: order.map((k) => m.answers?.[k]).filter((a): a is Answer => !!a),
    ...(m.summary ? { summary: m.summary } : {}),
    sections: Object.values(m.sections ?? {}),
    observations: m.observations,
    pools: m.pools ?? [],
    decisions: m.decisions ?? [],
    quoteUsdc: m.quoteUsdc ?? "0.000000",
    ...(m.payments ? { payments: m.payments } : {}),
    cost: m.cost ?? { specialistsUsdc: "0.000000", dataUsdc: "0.000000", totalUsdc: "0.000000" },
    checker: m.checker ?? { passed: 0, withheld: 0 },
  };
}
