/**
 * The catalog: one Zod schema and one line of description per component (#74, UC-032 step 2).
 *
 * Components follow A2UI 1.0: a flat list of {id, component, ...props}, children by id, the
 * tree hanging from the component whose id is "root". Every figure is bound with
 * {"@path": "/observations/<ID>"}; a schema never accepts a literal number where a figure
 * goes. Paths are checked against the data model separately (validate.ts), because a schema
 * cannot know which observations a run collected.
 */
import { z } from "zod";

/** A binding to the data model: a JSON Pointer whose shape is fixed per prop. */
export function bound(pattern: RegExp, description: string) {
  return z
    .strictObject({ "@path": z.string().regex(pattern, `must point at ${description}`) }, { error: `must be bound with {"@path": ...} to ${description}, not a literal` })
    .describe(description);
}

export const PATHS = {
  observation: /^\/observations\/[^/]+$/,
  answer: /^\/answers\/(market|liquidity|safety)$/,
  answers: /^\/answers$/,
  section: /^\/(sections\/[^/]+|summary)$/,
  payments: /^\/payments$/,
  charge: /^\/payments\/charges\/\d+$/,
  receipt: /^\/payments\/charges\/\d+\/receipt$/,
  cost: /^\/cost$/,
  checker: /^\/checker$/,
  asset: /^\/asset$/,
  stock: /^\/wrappers\/[^/]+$/,
  row: /^\/wrappers\/[^/]+\/rows\/\d+$/,
  timeline: /^\/timeline$/,
} as const;

const obs = bound(PATHS.observation, '/observations/<ID>');
const id = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,40}$/, "must be a letter or _ then up to 40 letters, digits or _");
/** Short label text. Numbers in it are policed by validate() (textNumbers option), not here. */
const label = (max: number) => z.string().trim().min(1).max(max);
const children = z.array(id).min(1).max(24);
const httpsUrl = z.string().url().regex(/^https:\/\//, "must be an https URL").max(300);

function component<N extends string, S extends z.ZodRawShape>(name: N, shape: S) {
  return z.strictObject({ id, component: z.literal(name), ...shape });
}

export const schemas = {
  Column: component("Column", { children }),
  Row: component("Row", { children }),
  Text: component("Text", { text: label(700), variant: z.enum(["body", "caption", "heading"]).optional() }),
  DueDiligenceBrief: component("DueDiligenceBrief", { asset: bound(PATHS.asset, "/asset") }),
  AnswerTriad: component("AnswerTriad", { answers: bound(PATHS.answers, "/answers") }),
  VerdictCard: component("VerdictCard", { answer: bound(PATHS.answer, "/answers/market | /answers/liquidity | /answers/safety") }),
  ResultHero: component("ResultHero", {
    figure: obs,
    label: label(80),
    status: label(160).optional(),
    trend: z.array(obs).min(2).max(30).optional(),
  }),
  FigureTiles: component("FigureTiles", { items: z.array(obs).min(1).max(4) }),
  CitationChip: component("CitationChip", { observation: obs }),
  CitationList: component("CitationList", { items: z.array(obs).min(1).max(12) }),
  ObservationPanel: component("ObservationPanel", { observation: obs }),
  SentenceAudit: component("SentenceAudit", { section: bound(PATHS.section, "/sections/<role> | /summary") }),
  StepTable: component("StepTable", {
    title: label(80).optional(),
    rows: z.array(z.strictObject({ label: label(80), figure: obs })).min(1).max(12),
  }),
  PaymentSteps: component("PaymentSteps", { payments: bound(PATHS.payments, "/payments") }),
  ReceiptCard: component("ReceiptCard", { charge: bound(PATHS.charge, "/payments/charges/<i>") }),
  CostSummary: component("CostSummary", { cost: bound(PATHS.cost, "/cost"), checker: bound(PATHS.checker, "/checker") }),
  HolderConcentration: component("HolderConcentration", { top10: obs, largest: obs.optional(), holders: obs.optional() }),
  WrapperComparisonTable: component("WrapperComparisonTable", { stock: bound(PATHS.stock, "/wrappers/<TICKER>") }),
  GapGauge: component("GapGauge", { row: bound(PATHS.row, "/wrappers/<TICKER>/rows/<i>") }),
  TokenMark: component("TokenMark", {
    issuer: z.enum(["xstocks", "ondo", "backpack", "securitize"]),
    tokenImage: httpsUrl.optional(),
    issuerImage: httpsUrl.optional(),
  }),
  Timeline: component("Timeline", { events: bound(PATHS.timeline, "/timeline") }),
} as const;

export type ComponentName = keyof typeof schemas;
export const COMPONENT_NAMES = Object.keys(schemas) as ComponentName[];

export const anyComponent = z.discriminatedUnion("component", Object.values(schemas) as unknown as [
  (typeof schemas)[ComponentName],
  ...(typeof schemas)[ComponentName][],
]);

export type Component = z.infer<typeof anyComponent>;
export type ComponentOf<N extends ComponentName> = z.infer<(typeof schemas)[N]>;

/** Components that hold other components by id. */
export const CONTAINERS: ReadonlySet<ComponentName> = new Set(["Column", "Row"]);

/** What the agent is told about each component; the prompt and the published catalog share this. */
export const DESCRIPTIONS: Record<ComponentName, string> = {
  Column: "Stacks children top to bottom. Use as the root of an answer.",
  Row: "Places children side by side, wrapping on a phone.",
  Text: "Short prose. Cite evidence as [S4]; any number must equal a cited observation.",
  DueDiligenceBrief: "The whole standard brief: answers, summary, each specialist's audited sentences, payments.",
  AnswerTriad: "The brief's three rule-based answers (market, liquidity, safety) side by side.",
  VerdictCard: "One of the brief's three rule-based answers with its status, headline and cited points.",
  ResultHero: "One headline figure with its label, a status line and an optional small trend chart.",
  FigureTiles: "One to four observations as large labelled figures.",
  CitationChip: "One observation as an inline chip that opens its provenance.",
  CitationList: "Observations as a list: metric, readable value, source.",
  ObservationPanel: "Full provenance of one observation: exact value, endpoint, JSON pointer, time, digest.",
  SentenceAudit: "A specialist's sentences (or the summary), each with its claim-checker result and citations.",
  StepTable: "Labelled figures as rows, amounts right-aligned. Labels are words; figures are bound.",
  PaymentSteps: "Each specialist hired: tokens, receipt and USDC charged, with in-browser receipt verification.",
  ReceiptCard: "One specialist's charge and its signed receipt, verifiable in the browser.",
  CostSummary: "What the brief cost (specialists, data, total) and the claim checker's result.",
  HolderConcentration: "Share of supply held by the top ten holders and the largest one, as bars.",
  WrapperComparisonTable: "A tokenized stock's Solana wrappers: price, gap to the share, pool, redemption. Widest live gap first.",
  GapGauge: "One wrapper's gap to its share on a bar centred on the share price, with risk and fair-value bands.",
  TokenMark: "A wrapper issuer's mark: the given image, else a monogram. No brand assets are bundled.",
  Timeline: "The run's steps in order with times and links to the evidence or transaction each produced.",
};

/** Renderer functions. None is agent-callable; signing and swaps are never in the catalog. */
export const functionSchemas = {
  openExplorerLink: z.strictObject({ "@call": z.literal("openExplorerLink"), args: z.strictObject({ url: httpsUrl.regex(/^https:\/\/(explorer\.solana\.com|solscan\.io)\//, "must be a Solana explorer link") }) }),
  verifyReceipt: z.strictObject({ "@call": z.literal("verifyReceipt"), args: z.strictObject({ receipt: bound(PATHS.receipt, "/payments/charges/<i>/receipt") }) }),
} as const;

export const FUNCTIONS: Record<keyof typeof functionSchemas, { description: string; returnType: string; allowedCallers: "rendererOnly"; requiresUserActivation: boolean }> = {
  openExplorerLink: { description: "Open a Solana explorer page for a cited transaction or account, after the reader taps.", returnType: "void", allowedCallers: "rendererOnly", requiresUserActivation: true },
  verifyReceipt: { description: "Check a specialist's signed receipt with WebCrypto in the reader's browser.", returnType: "boolean", allowedCallers: "rendererOnly", requiresUserActivation: false },
};
