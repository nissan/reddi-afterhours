/**
 * Validation of a surface's components against the catalog and the data model (#74).
 *
 * Refused: unknown components or props (SC-032-03), a figure that is not bound to an
 * observation (SC-032-02), a path that names nothing in this data (an observation the run
 * did not collect), numbers in text outside a citation unless the host checks them itself,
 * and a tree that does not hang from "root" exactly once.
 *
 * Lifted from Reddi-REDD's src/a2ui/catalog.ts (concierge, #82) with its result shape kept.
 */
import { anyComponent, CONTAINERS, schemas, type Component, type ComponentName } from "./components.ts";
import type { DataModel } from "./types.ts";

export interface ValidateOptions {
  /**
   * "reject" (default): text and labels may not state a number outside a [ID] citation.
   * "allow": the host claim-checks numbers in text itself (Reddi-REDD's check.ts does).
   */
  textNumbers?: "reject" | "allow";
  /** Most components in one surface. Default 24. */
  maxComponents?: number;
  /** Deepest nesting below root. Default 6. */
  maxDepth?: number;
}

export interface Issue {
  /** Component id, then the field, e.g. "verdict.answer" or "tiles.items.1". */
  path: string;
  message: string;
}

export type Validation =
  | { ok: true; components: Component[] }
  | { ok: false; reasons: string[]; issues: Issue[] };

/** Resolve a JSON Pointer in the data model; undefined when it names nothing. */
export function resolve(model: unknown, path: string): unknown {
  if (!path.startsWith("/")) return undefined;
  if (path === "/") return model;
  let at: unknown = model;
  for (const raw of path.slice(1).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (at === null || typeof at !== "object" || !Object.prototype.hasOwnProperty.call(at, key)) return undefined;
    at = (at as Record<string, unknown>)[key];
  }
  return at;
}

export const isBound = (v: unknown): v is { "@path": string } =>
  !!v && typeof v === "object" && !Array.isArray(v) && typeof (v as Record<string, unknown>)["@path"] === "string" && Object.keys(v).length === 1;

/** Every binding in a component, with the field it sits in ("items.2", "rows.0.figure"). */
export function bindingsOf(c: Record<string, unknown>): Array<{ field: string; path: string }> {
  const out: Array<{ field: string; path: string }> = [];
  const walk = (v: unknown, field: string) => {
    if (isBound(v)) out.push({ field, path: v["@path"] });
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${field}.${i}`));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, field ? `${field}.${k}` : k);
  };
  for (const [k, v] of Object.entries(c)) if (k !== "id" && k !== "component") walk(v, k);
  return out;
}

/** Text and labels an agent writes, by field. */
function writtenText(c: Component): Array<{ field: string; text: string }> {
  switch (c.component) {
    case "Text": return [{ field: "text", text: c.text }];
    case "ResultHero": return [{ field: "label", text: c.label }, ...(c.status ? [{ field: "status", text: c.status }] : [])];
    case "StepTable": return [...(c.title ? [{ field: "title", text: c.title }] : []), ...c.rows.map((r, i) => ({ field: `rows.${i}.label`, text: r.label }))];
    default: return [];
  }
}

/** Whether text states a number outside its [ID] citations. Rank labels ("top 10") are not figures. */
export function statesNumber(text: string): boolean {
  return /\d/.test(text.replace(/\[[^\]]*\]/g, "").replace(/\btop[\s-]?\d{1,3}\b/gi, "top"));
}

export function validate(input: unknown, model: DataModel, opts: ValidateOptions = {}): Validation {
  const max = opts.maxComponents ?? 24;
  const maxDepth = opts.maxDepth ?? 6;
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  if (!Array.isArray(input) || input.length === 0) return fail([{ path: "", message: "no components" }]);
  if (input.length > max) return fail([{ path: "", message: `more than ${max} components` }]);

  const byId = new Map<string, Component>();
  const named = new Set<string>();
  input.forEach((raw, i) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return add(`[${i}]`, "a component is not an object");
    const c = raw as Record<string, unknown>;
    const id = typeof c.id === "string" ? c.id : `[${i}]`;
    if (typeof c.id !== "string") return add(id, `bad component id ${JSON.stringify(c.id)}`);
    if (named.has(id)) return add(id, `duplicate id ${id}`);
    named.add(id);
    const name = c.component;
    if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(schemas, name)) {
      return add(`${id}.component`, `${JSON.stringify(name)} is not in the catalog`);
    }
    const parsed = schemas[name as ComponentName].safeParse(c);
    if (!parsed.success) {
      const at = (path: PropertyKey[]) => `${id}${path.length ? `.${path.map(String).join(".")}` : ""}`;
      // An object missing "@path" where a binding goes is a literal written in place of a figure: say so once.
      const literal = new Set(
        parsed.error.issues
          .filter((e) => e.path[e.path.length - 1] === "@path" && e.code === "invalid_type")
          .map((e) => at(e.path.slice(0, -1))),
      );
      for (const l of literal) add(l, 'must be bound with {"@path": ...}, not a literal');
      for (const e of parsed.error.issues) {
        if (e.path[e.path.length - 1] === "@path" && literal.has(at(e.path.slice(0, -1)))) continue;
        if (e.code === "unrecognized_keys") {
          if (literal.has(at(e.path))) continue;
          for (const k of e.keys) add(`${at(e.path)}.${k}`, `${name} has no property ${k}`);
        } else add(at(e.path), e.message);
      }
      return;
    }
    const comp = parsed.data as Component;
    for (const b of bindingsOf(c)) {
      if (resolve(model, b.path) !== undefined) continue;
      const obsId = /^\/observations\/([^/]+)$/.exec(b.path)?.[1];
      add(`${id}.${b.field}`, `${b.path} names nothing in this data${obsId ? `: observation ${obsId} was not collected in this run` : ""}`);
    }
    if ((opts.textNumbers ?? "reject") === "reject") {
      for (const t of writtenText(comp)) {
        if (statesNumber(t.text)) add(`${id}.${t.field}`, `states a number outside a citation; bind figures with {"@path": "/observations/<ID>"}`);
      }
    }
    byId.set(id, comp);
  });

  const root = byId.get("root");
  if (!root && !named.has("root")) add("root", 'no component with id "root"');
  else if (!issues.length) {
    const seen = new Set<string>();
    const walk = (id: string, depth: number, from: string) => {
      if (depth > maxDepth) return add(from, `tree deeper than ${maxDepth}`);
      if (seen.has(id)) return add(from, `${id} appears twice in the tree`);
      seen.add(id);
      const c = byId.get(id);
      if (!c) return add(from, `child ${id} is not defined`);
      if (CONTAINERS.has(c.component) && "children" in c) c.children.forEach((ch, i) => walk(ch, depth + 1, `${id}.children.${i}`));
    };
    walk("root", 0, "root");
    for (const id of byId.keys()) if (!seen.has(id)) add(id, `${id} is not reachable from root`);
  }
  return issues.length ? fail(issues) : { ok: true, components: [...byId.values()] };
}

function fail(issues: Issue[]): Validation {
  const reasons = [...new Set(issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)))];
  return { ok: false, reasons, issues };
}

/** Parse one component without data checks, for tools that only need the shape. */
export function parseComponent(raw: unknown) {
  return anyComponent.safeParse(raw);
}

/**
 * Check the host's data model itself: every figure in it must name an observation the model
 * holds. Answer points that state a number need a citation; wrapper rows bind price, gap and
 * pool to observations (or null). Hosts run this on the model they build; a failure names the
 * field so the host can fix its builder.
 */
export function validateModel(model: DataModel): { ok: true } | { ok: false; reasons: string[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const has = (id: string) => Object.prototype.hasOwnProperty.call(model.observations, id);
  const checkBound = (v: unknown, path: string) => {
    if (v === null) return;
    if (!isBound(v)) return issues.push({ path, message: 'must be bound with {"@path": "/observations/<ID>"} or null, not a literal' });
    const id = /^\/observations\/([^/]+)$/.exec(v["@path"])?.[1];
    if (!id) issues.push({ path, message: "must point at /observations/<ID>" });
    else if (!has(id)) issues.push({ path, message: `observation ${id} was not collected` });
  };
  for (const [key, a] of Object.entries(model.answers ?? {})) {
    if (!a) continue;
    a.points.forEach((p, i) => {
      const path = `answers.${key}.points.${i}`;
      if (statesNumber(p.text) && p.ids.length === 0) issues.push({ path: `${path}.ids`, message: "states a figure with no observation ID" });
      for (const id of p.ids) if (!has(id)) issues.push({ path: `${path}.ids`, message: `observation ${id} was not collected` });
    });
  }
  for (const [ticker, s] of Object.entries(model.wrappers ?? {})) {
    s.rows.forEach((r, i) => {
      for (const f of ["gap", "price", "pool"] as const) checkBound((r as unknown as Record<string, unknown>)[f], `wrappers.${ticker}.rows.${i}.${f}`);
    });
  }
  if (!issues.length) return { ok: true };
  return { ok: false, reasons: issues.map((i) => `${i.path}: ${i.message}`), issues };
}
