import type { jsPDF } from "jspdf";

/**
 * Helvetica/Times in jsPDF use WinAnsi and do not include ₹ (U+20B9) or many
 * typographic Unicode characters. Missing glyphs get wrong advance widths and
 * show up as large gaps (e.g. "₹14000" → "₹    14000") in Edit PDF preview.
 */
export function sanitizePdfText(input: unknown): string {
  return String(input ?? "")
    .replace(/\u20B9/g, "Rs.") // ₹ Indian Rupee
    .replace(/\u20A8/g, "Rs.") // ₨ Rupee
    .replace(/\u20AC/g, "EUR ") // € (also missing in standard Helvetica metrics path)
    .replace(/\u00A3/g, "GBP ") // £
    .replace(/\u00A0/g, " ") // nbsp
    .replace(/[\u200B-\u200D\uFEFF]/g, "") // zero-width / BOM
    .replace(/[\u2028\u2029]/g, "\n") // line/paragraph separators
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, "...")
    .replace(/[–—]/g, "-");
}

function sanitizePdfTextArg(text: string | string[]): string | string[] {
  if (Array.isArray(text)) return text.map((line) => sanitizePdfText(line));
  return sanitizePdfText(text);
}

/**
 * Patch a jsPDF instance so all text measurement and drawing go through
 * {@link sanitizePdfText}. Call once right after `new jsPDF(...)`.
 */
export function attachPdfTextSanitizer(doc: jsPDF): jsPDF {
  const anyDoc = doc as jsPDF & {
    text: (...args: unknown[]) => unknown;
    splitTextToSize: (text: string, maxlen: number, options?: unknown) => string[];
    getTextWidth: (text: string) => number;
  };

  const origText = anyDoc.text.bind(doc);
  const origSplit = anyDoc.splitTextToSize.bind(doc);
  const origWidth = anyDoc.getTextWidth.bind(doc);

  anyDoc.text = ((text: unknown, ...rest: unknown[]) => {
    const cleaned =
      typeof text === "string" || Array.isArray(text) ? sanitizePdfTextArg(text as string | string[]) : text;
    return origText(cleaned, ...rest);
  }) as typeof anyDoc.text;

  anyDoc.splitTextToSize = ((text: string, maxlen: number, options?: unknown) => {
    return origSplit(sanitizePdfText(text), maxlen, options);
  }) as typeof anyDoc.splitTextToSize;

  anyDoc.getTextWidth = ((text: string) => {
    return origWidth(sanitizePdfText(text));
  }) as typeof anyDoc.getTextWidth;

  return doc;
}
