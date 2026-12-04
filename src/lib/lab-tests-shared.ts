/**
 * Client-safe laboratory catalog helpers (no Prisma / Node imports).
 */

export interface LabTestDto {
  id: string;
  name: string;
  fee: number;
  isActive: boolean;
}

export function normalizeLabTestName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function serializeLabTest(row: {
  id: string;
  name: string;
  fee: { toString(): string } | number;
  isActive: boolean;
}): LabTestDto {
  return {
    id: row.id,
    name: row.name,
    fee: Number(row.fee),
    isActive: row.isActive,
  };
}

export function sumFeesForLabTests(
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

export function formatLabTestNamesFromCatalog(
  catalog: Array<{ id: string; name: string }>,
  selectedIds: string[]
): string {
  const byId = new Map(catalog.map((t) => [t.id, t.name]));
  return selectedIds
    .map((id) => byId.get(id))
    .filter((n): n is string => Boolean(n))
    .join(", ");
}
