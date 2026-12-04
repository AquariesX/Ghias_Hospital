import { getPrisma } from "@/lib/prisma";
import { DIAGNOSTIC_PRESETS } from "@/lib/diagnostic-presets";
import {
  normalizeImagingTestName,
  serializeImagingTest,
  type ImagingCategoryCode,
} from "@/lib/imaging-tests-shared";

export type { ImagingTestDto, ImagingCategoryCode } from "@/lib/imaging-tests-shared";
export {
  normalizeImagingTestName,
  serializeImagingTest,
  sumFeesForImagingTests,
  formatImagingTestNamesFromCatalog,
  imagingCategoryLabel,
} from "@/lib/imaging-tests-shared";

/**
 * Idempotently insert built-in ultrasound / X-ray presets if missing.
 * Never overwrites an existing fee/name for a matching category + normalized name.
 * Server-only — do not import from Client Components.
 */
export async function ensureDefaultImagingTests(
  category?: ImagingCategoryCode
): Promise<void> {
  const prisma = getPrisma();
  const categories: ImagingCategoryCode[] = category
    ? [category]
    : ["ULTRASOUND", "XRAY"];

  for (const cat of categories) {
    const presets = DIAGNOSTIC_PRESETS[cat] || [];
    for (const preset of presets) {
      const nameNormalized = normalizeImagingTestName(preset.name);
      await prisma.imagingTest.upsert({
        where: {
          category_nameNormalized: {
            category: cat,
            nameNormalized,
          },
        },
        update: {},
        create: {
          category: cat,
          name: preset.name.trim().replace(/\s+/g, " "),
          nameNormalized,
          fee: preset.fee,
          isActive: true,
        },
      });
    }
  }
}

export { serializeImagingTest as toImagingTestDto };
