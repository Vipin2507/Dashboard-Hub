import { describe, expect, it } from "vitest";
import { sanitizePdfText } from "@/lib/pdfText";

describe("sanitizePdfText", () => {
  it("replaces rupee symbol so Helvetica metrics stay stable", () => {
    expect(sanitizePdfText("₹14000")).toBe("Rs.14000");
    expect(sanitizePdfText("Amount ₹14,000 only")).toBe("Amount Rs.14,000 only");
  });

  it("normalizes common typography that breaks WinAnsi fonts", () => {
    expect(sanitizePdfText("“smart” quotes… and–dashes")).toBe("\"smart\" quotes... and-dashes");
    expect(sanitizePdfText("a\u00A0b\u200Bc")).toBe("a bc");
  });
});
