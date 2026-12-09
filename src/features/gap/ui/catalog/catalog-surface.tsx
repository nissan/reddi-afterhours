/**
 * Draw a whole catalog surface after validating it (#64). Validation loads zod, so this file is kept
 * apart from the row renderer the board uses at start-up.
 */
import { check } from '@/features/gap/catalog/check'
import type { Component, Surface } from '@/features/gap/catalog/contract'
import { NATIVE, renderNode, type RowFooters } from '@/features/gap/ui/catalog/catalog-renderer'

/** True when this surface passes the catalog's checks and uses only components GapWatch draws. */
export function drawable(surface: Surface): boolean {
  return surface.components.every((c: Component) => NATIVE.has(c.component)) && check(surface).length === 0
}

/** Draw a validated catalog surface, or nothing when it fails validation. */
export function CatalogSurface({ surface, footers }: { surface: Surface; footers?: RowFooters }) {
  if (!drawable(surface)) return null
  return <>{renderNode(surface, 'root', footers)}</>
}
