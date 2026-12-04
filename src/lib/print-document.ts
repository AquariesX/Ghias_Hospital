/**
 * Hospital document printing helpers.
 *
 * Physical printers (especially HP LaserJet via Chromium) mis-scale content that
 * uses position:fixed, forced html/body mm sizes, or print nodes trapped inside
 * modal/overflow ancestors. This helper:
 * 1. Marks the intended paper format on <html>
 * 2. Injects a hard @page rule (A4 single sheet / thermal) for Chromium reliability
 * 3. Temporarily reparents the document node under <body>
 * 4. Waits for fonts, then calls window.print()
 * 5. Restores DOM + format attribute after printing
 */

export type HospitalPrintFormat = "a4" | "thermal";

const FORMAT_ATTR = "data-print-format";
const PAGE_STYLE_ID = "hospital-print-page-style";

function ensurePrintPageStyle(format: HospitalPrintFormat): HTMLStyleElement {
  let style = document.getElementById(PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = PAGE_STYLE_ID;
    document.head.appendChild(style);
  }

  // Unnamed @page is more reliable than named pages alone in Chromium PDF.
  // A4 content is capped in CSS well under the printable box to prevent page 2.
  style.textContent =
    format === "a4"
      ? `@page { size: A4 portrait; margin: 8mm; }`
      : `@page { size: 80mm auto; margin: 2mm; }`;

  return style;
}

function removePrintPageStyle(): void {
  document.getElementById(PAGE_STYLE_ID)?.remove();
}

export async function printHospitalDocument(options: {
  element: HTMLElement | null | undefined;
  format: HospitalPrintFormat;
  /** Optional extra work after print dialog closes (e.g. form reset). */
  onAfterPrint?: () => void;
}): Promise<void> {
  const { element, format, onAfterPrint } = options;
  if (!element || typeof window === "undefined") return;

  const root = document.documentElement;
  const previousFormat = root.getAttribute(FORMAT_ATTR);
  root.setAttribute(FORMAT_ATTR, format);
  ensurePrintPageStyle(format);

  const parent = element.parentNode;
  const nextSibling = element.nextSibling;
  const moved = Boolean(parent && parent !== document.body);

  if (moved && parent) {
    document.body.appendChild(element);
  }

  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Font loading failures should not block printing.
  }

  // Let layout settle after reparenting before opening the print dialog.
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;

    if (moved && parent) {
      try {
        if (nextSibling && nextSibling.parentNode === parent) {
          parent.insertBefore(element, nextSibling);
        } else {
          parent.appendChild(element);
        }
      } catch {
        // Parent may have unmounted during print; ignore restore errors.
      }
    }

    removePrintPageStyle();

    if (previousFormat) {
      root.setAttribute(FORMAT_ATTR, previousFormat);
    } else {
      root.removeAttribute(FORMAT_ATTR);
    }

    window.removeEventListener("afterprint", cleanup);
    onAfterPrint?.();
  };

  window.addEventListener("afterprint", cleanup);
  window.print();

  // Fallback when afterprint does not fire (some Windows print paths).
  window.setTimeout(cleanup, 2500);
}

export function queryPrintDocument(
  format: HospitalPrintFormat
): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return document.querySelector<HTMLElement>(
    `[data-print-document="${format}"]`
  );
}
