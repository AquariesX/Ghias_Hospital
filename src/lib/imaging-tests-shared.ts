/**
 * Client-safe ultrasound / X-ray catalog helpers (no Prisma / Node imports).
 */

export type ImagingCategoryCode = "ULTRASOUND" | "XRAY";

export interface ImagingTestDto {
  id: string;
  category: ImagingCategoryCode;
  name: string;
  fee: number;
  isActive: boolean;
}

export function normalizeImagingTestName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function serializeImagingTest(row: {
  id: string;
  category: string;
  name: string;
  fee: { toString(): string } | number;
  isActive: boolean;
}): ImagingTestDto {
  return {
    id: row.id,
    category: row.category as ImagingCategoryCode,
    name: row.name,
    fee: Number(row.fee),
    isActive: row.isActive,
  };
}

export function sumFeesForImagingTests(
  catalog: Array<{ id: string; name: string; fee: number }>,
  selectedIds: string[]
): number {
  const byId = new Map(catalog.map((t) => [t.id, t.fee]));
  let total = 0;
  for (const id of selectedIds) {
    const fee = byId.get(id);
    if (typeof fee === "number" && !Number.isNaN(fee)) total += fee;
  }
  return total;
}

export function formatImagingTestNamesFromCatalog(
  catalog: Array<{ id: string; name: string }>,
  selectedIds: string[]
): string {
  const byId = new Map(catalog.map((t) => [t.id, t.name]));
  return selectedIds
    .map((id) => byId.get(id))
    .filter((n): n is string => Boolean(n))
    .join(", ");
}

export function imagingCategoryLabel(category: ImagingCategoryCode): string {
  return category === "ULTRASOUND" ? "Ultrasound" : "X-Ray";
}
