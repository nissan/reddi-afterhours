/** A2UI 1.0 messages that carry a surface to a renderer (lifted from Reddi-REDD src/a2ui/catalog.ts, #82). */
import type { Component } from "./components.ts";
import { CATALOG_ID } from "./catalog.ts";
import type { DataModel } from "./types.ts";
import { bindingsOf, isBound, resolve } from "./validate.ts";

export const A2UI_VERSION = "1.0";

export type A2uiMessage =
  | { version: "1.0"; createSurface: { surfaceId: string; catalogId: string; metadata?: { extensions?: Record<string, unknown> } } }
  | { version: "1.0"; updateComponents: { surfaceId: string; components: Component[] } }
  | { version: "1.0"; updateDataModel: { surfaceId: string; path: string; value: unknown } }
  | { version: "1.0"; deleteSurface: { surfaceId: string } };

function setAt(target: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.slice(1).split("/").map((k) => k.replace(/~1/g, "/").replace(/~0/g, "~"));
  let at = target;
  keys.forEach((k, i) => {
    if (i === keys.length - 1) at[k] = value;
    else at = (at[k] ??= /^\d+$/.test(keys[i + 1]!) ? [] : {}) as Record<string, unknown>;
  });
}

/** Observation IDs a value refers to: bindings to /observations/<ID> and `ids` lists (answer points, sentences). */
function referencedObservations(v: unknown, out: Set<string>) {
  if (isBound(v)) {
    const m = /^\/observations\/([^/]+)$/.exec(v["@path"]);
    if (m) out.add(m[1]!);
  } else if (Array.isArray(v)) v.forEach((x) => referencedObservations(x, out));
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (k === "ids" && Array.isArray(x)) x.forEach((id) => typeof id === "string" && out.add(id));
      else referencedObservations(x, out);
    }
  }
}

/**
 * Copy only what the components read (plus the asset), keyed the same way, with every
 * observation those parts cite. A full brief needs the whole model, so it gets it.
 */
export function slice(model: DataModel, components: Component[]): Partial<DataModel> {
  if (components.some((c) => c.component === "DueDiligenceBrief")) return model;
  const out: Record<string, unknown> = model.asset ? { asset: model.asset } : {};
  const ids = new Set<string>();
  for (const c of components) {
    for (const b of bindingsOf(c as unknown as Record<string, unknown>)) {
      const value = resolve(model, b.path);
      if (value === undefined) continue;
      if (b.path.startsWith("/observations/")) ids.add(b.path.slice("/observations/".length));
      else {
        setAt(out, b.path, value);
        referencedObservations(value, ids);
      }
    }
  }
  // A GapGauge also needs its stock's thresholds.
  for (const c of components) {
    if (c.component === "GapGauge") {
      const stock = c.row["@path"].replace(/\/rows\/\d+$/, "");
      const s = resolve(model, stock) as { thresholds?: unknown } | undefined;
      if (s?.thresholds !== undefined) setAt(out, `${stock}/thresholds`, s.thresholds);
    }
  }
  const observations: DataModel["observations"] = {};
  for (const id of ids) if (model.observations[id]) observations[id] = model.observations[id]!;
  // Only send observations when something reads them (A2UI hosts check the model against the components).
  if (Object.keys(observations).length) out.observations = observations;
  return out as Partial<DataModel>;
}

/** Key for the host app's own surface metadata. A2UI 1.0 only allows metadata under extensions.<identifier>. */
export const METADATA_EXTENSION = "reddi_redd";

/** A surface as the A2UI 1.0 stream a renderer consumes: create it, send components, send their data. */
export function toMessages(
  surfaceId: string,
  components: Component[],
  model: DataModel,
  metadata: Record<string, unknown> = {},
  opts: { catalogId?: string; extension?: string } = {},
): A2uiMessage[] {
  const meta = Object.keys(metadata).length ? { extensions: { [opts.extension ?? METADATA_EXTENSION]: metadata } } : {};
  return [
    { version: A2UI_VERSION, createSurface: { surfaceId, catalogId: opts.catalogId ?? CATALOG_ID, metadata: meta } },
    { version: A2UI_VERSION, updateComponents: { surfaceId, components } },
    { version: A2UI_VERSION, updateDataModel: { surfaceId, path: "/", value: slice(model, components) } },
  ];
}

export interface SurfaceState {
  surfaceId: string;
  catalogId?: string;
  components: Component[];
  model: DataModel;
}

/** Apply a message stream to surfaces, in order. Unknown messages are ignored; deleteSurface removes one. */
export function applyMessages(messages: A2uiMessage[], surfaces: Map<string, SurfaceState> = new Map()): Map<string, SurfaceState> {
  for (const m of messages) {
    if ("createSurface" in m) {
      surfaces.set(m.createSurface.surfaceId, { surfaceId: m.createSurface.surfaceId, catalogId: m.createSurface.catalogId, components: [], model: { observations: {} } });
    } else if ("updateComponents" in m) {
      const s = surfaces.get(m.updateComponents.surfaceId);
      if (!s) continue;
      const byId = new Map(s.components.map((c) => [c.id, c]));
      for (const c of m.updateComponents.components) byId.set(c.id, c);
      s.components = [...byId.values()];
    } else if ("updateDataModel" in m) {
      const s = surfaces.get(m.updateDataModel.surfaceId);
      if (!s) continue;
      const { path, value } = m.updateDataModel;
      if (path === "/" || path === "") s.model = { observations: {}, ...(value as object) } as DataModel;
      else setAt(s.model as unknown as Record<string, unknown>, path, value);
    } else if ("deleteSurface" in m) surfaces.delete(m.deleteSurface.surfaceId);
  }
  return surfaces;
}
