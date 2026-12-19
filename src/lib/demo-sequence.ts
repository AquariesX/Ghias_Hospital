import { isDemoMode } from "./app-mode";
import { getPrismaBase } from "./prisma";

/**
 * Demo isolation hides other visitors' rows from the request-scoped client.
 * Sequence allocators must still see every committed row so MR/token/IDs stay unique.
 */
export async function maxWithDemoBase(
  isolatedMax: number,
  baseMax: () => Promise<number>
): Promise<number> {
  if (!isDemoMode()) return isolatedMax;
  const globalMax = await baseMax();
  return Math.max(isolatedMax, globalMax);
}

export async function existsOnDemoBase(
  check: (base: ReturnType<typeof getPrismaBase>) => Promise<boolean>
): Promise<boolean> {
  if (!isDemoMode()) return false;
  return check(getPrismaBase());
}
