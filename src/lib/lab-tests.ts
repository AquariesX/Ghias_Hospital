import { getPrisma } from "@/lib/prisma";
import { DEFAULT_LAB_TESTS } from "@/lib/diagnostic-presets";
import {
  normalizeLabTestName,
  serializeLabTest,
} from "@/lib/lab-tests-shared";

export type { LabTestDto } from "@/lib/lab-tests-shared";
export {
  normalizeLabTestName,
  serializeLabTest,
  sumFeesForLabTests,
  formatLabTestNamesFromCatalog,
} from "@/lib/lab-tests-shared";

/**
 * Idempotently insert the built-in lab catalog if missing.
 * Never overwrites an existing fee/name for a matching normalized name.
 * Server-only — do not import from Client Components.
 */
export async function ensureDefaultLabTests(): Promise<void> {
  const prisma = getPrisma();
  for (const preset of DEFAULT_LAB_TESTS) {
    const nameNormalized = normalizeLabTestName(preset.name);
    await prisma.labTest.upsert({
      where: { nameNormalized },
      update: {},
      create: {
        name: preset.name.trim().replace(/\s+/g, " "),
        nameNormalized,
        fee: preset.fee,
        isActive: true,
      },
    });
  }
}

export { serializeLabTest as toLabTestDto };
