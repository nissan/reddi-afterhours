/**
 * Splits brief prose with [M3]-style citations into text and chips, and decides
 * per citation whether the chip should carry the figure itself.
 *
 * A model sometimes writes the citation in place of the number ("price is [M2] USD",
 * "hold [S4]%"). Then the chip shows the readable value and the unit the model wrote
 * after it is dropped, because the readable value already carries it. When the text
 * just before the citation already states a figure, the chip shows only its id.
 * Within one bracket, a value repeated by the previous chip is not shown twice
 * ("none set S1 S2", not "none set S1 none set S2").
 */
export type ProsePart = { text: string } | { id: string; value: string | null };

const CITE = /\[([A-Z]\d+(?:\s*,\s*[A-Z]?\d+)*)\]/g;
const UNIT_AFTER = /^(\s*)(%|USD\b|usd\b|US dollars\b|dollars\b)/;

function statesFigure(clause: string): boolean {
  // Rank labels such as "top 10" are not figures (the checker exempts them too).
  return /\d/.test(clause.replace(/\btop[\s-]?\d{1,3}\b/gi, "top"));
}

export function proseParts(text: string, readableOf: (id: string) => string | undefined): ProsePart[] {
  const parts: ProsePart[] = [];
  let at = 0;
  let carried: string | null = null; // the readable value the last chip showed
  const pushText = (t: string) => {
    const u = carried === null ? null : UNIT_AFTER.exec(t);
    if (u && carried !== null && (u[2] === "%" ? carried.includes("%") : /\$|USD/.test(carried))) {
      t = u[1] + t.slice(u[0].length);
      t = t.replace(/^\s+(?=[.,;:!?)])/, "");
    }
    carried = null;
    if (t) parts.push({ text: t });
  };
  for (const m of text.matchAll(CITE)) {
    const before = text.slice(at, m.index);
    pushText(before);
    // The clause the citation belongs to: back to the previous citation or clause break.
    const clause = before.split(/[,;:]|\s[-–—]\s/).pop() ?? "";
    const wantValue = !statesFigure(clause);
    let letter = "";
    let last: string | null = null;
    for (const raw of m[1]!.split(",")) {
      const t = raw.trim();
      const id = /^[A-Z]/.test(t) ? t : `${letter}${t}`;
      letter = id[0]!;
      const readable = wantValue ? readableOf(id) ?? null : null;
      parts.push({ id, value: readable !== null && readable !== last ? readable : null });
      if (readable !== null) last = readable;
    }
    carried = wantValue ? last : null;
    at = m.index! + m[0].length;
  }
  pushText(text.slice(at));
  return parts;
}
