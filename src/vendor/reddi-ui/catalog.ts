/**
 * The published catalog: an A2UI 1.0 catalog document generated from the Zod schemas, and
 * the prompt text a planner is given. Both come from components.ts, so they cannot drift.
 */
import { z } from "zod";
import { COMPONENT_NAMES, DESCRIPTIONS, FUNCTIONS, functionSchemas, schemas, type ComponentName } from "./components.ts";

export const CATALOG_VERSION = "1.0";
/** Unchanged from the concierge's first catalog (#82) so stored answers keep resolving. */
export const CATALOG_ID = "https://reddi-redd-web.vercel.app/a2ui/catalog/v1.json";

export const CATALOG_INSTRUCTIONS =
  'Answer with a Column root (id "root"). Bind every figure with {"@path": "/observations/<ID>"}; never write a number into a component. ' +
  "In Text, cite evidence as [ID] and state a number only when it equals a cited observation. Use only observation IDs from the data model.";

function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const s = z.toJSONSchema(schema, { target: "draft-2020-12", unrepresentable: "any" }) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

/** The catalog as an A2UI 1.0 catalog document (JSON Schema 2020-12). Top-level keys are only those the spec allows. */
export function catalogDocument(catalogId: string = CATALOG_ID) {
  const components: Record<string, unknown> = {};
  for (const name of COMPONENT_NAMES) {
    components[name] = { ...jsonSchemaOf(schemas[name]), description: DESCRIPTIONS[name] };
  }
  const functions: Record<string, unknown> = {};
  for (const [name, f] of Object.entries(FUNCTIONS)) {
    functions[name] = {
      ...jsonSchemaOf(functionSchemas[name as keyof typeof functionSchemas]),
      description: f.description,
      returnType: f.returnType,
      allowedCallers: f.allowedCallers,
      requiresUserActivation: f.requiresUserActivation,
    };
  }
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: catalogId,
    catalogId,
    protocolVersion: CATALOG_VERSION,
    title: "Reddi due-diligence components",
    description:
      "Components for answers about CoinGecko-checked due diligence (Reddi-REDD briefs, GapWatch wrapper gaps). Values are bound to the host's data model; literal figures appear only in Text, which the host claim-checks.",
    instructions: CATALOG_INSTRUCTIONS,
    components,
    functions,
    $defs: {
      anyComponent: { oneOf: COMPONENT_NAMES.map((n) => ({ $ref: `#/components/${n}` })), discriminator: { propertyName: "component" } },
      anyFunction: { oneOf: Object.keys(FUNCTIONS).map((n) => ({ $ref: `#/functions/${n}` })), discriminator: { propertyName: "@call" } },
    },
  };
}

/** Same document; the name the #77 export thread uses. */
export const catalogJson = catalogDocument;

/** Short prop signature per component, for the prompt. */
export const COMPONENT_PROPS: Record<ComponentName, string> = {
  Column: "children: [id, ...]",
  Row: "children: [id, ...]",
  Text: 'text: string (cite as [ID]), variant?: "body" | "caption" | "heading"',
  DueDiligenceBrief: 'asset: {"@path": "/asset"}',
  AnswerTriad: 'answers: {"@path": "/answers"}',
  VerdictCard: 'answer: {"@path": "/answers/market" | "/answers/liquidity" | "/answers/safety"}',
  ResultHero: 'figure: {"@path": "/observations/<ID>"}, label: words, status?: words, trend?: [2-30 observation bindings]',
  FigureTiles: 'items: [1-4 × {"@path": "/observations/<ID>"}]',
  CitationChip: 'observation: {"@path": "/observations/<ID>"}',
  CitationList: 'items: [1-12 × {"@path": "/observations/<ID>"}]',
  ObservationPanel: 'observation: {"@path": "/observations/<ID>"}',
  SentenceAudit: 'section: {"@path": "/sections/<role>" | "/summary"}',
  StepTable: 'title?: words, rows: [{label: words, figure: {"@path": "/observations/<ID>"}}] (1-12)',
  PaymentSteps: 'payments: {"@path": "/payments"}',
  ReceiptCard: 'charge: {"@path": "/payments/charges/<i>"}',
  CostSummary: 'cost: {"@path": "/cost"}, checker: {"@path": "/checker"}',
  HolderConcentration: 'top10: {"@path": "/observations/<ID>"}, largest?: same, holders?: same',
  WrapperComparisonTable: 'stock: {"@path": "/wrappers/<TICKER>"}',
  GapGauge: 'row: {"@path": "/wrappers/<TICKER>/rows/<i>"}',
  TokenMark: 'issuer: "xstocks" | "ondo" | "backpack" | "securitize", tokenImage?: https URL, issuerImage?: https URL',
  Timeline: 'events: {"@path": "/timeline"}',
};

/** The planner's catalog prompt: rules, then one line per component. Optionally only some components. */
export function catalogPrompt(only: ComponentName[] = COMPONENT_NAMES): string {
  const lines = only.map((n) => `- ${n} {${COMPONENT_PROPS[n]}}: ${DESCRIPTIONS[n]}`);
  return [
    "Reply with a JSON array of A2UI 1.0 components: a flat list of {\"id\", \"component\", ...props}.",
    CATALOG_INSTRUCTIONS,
    "Components:",
    ...lines,
  ].join("\n");
}
