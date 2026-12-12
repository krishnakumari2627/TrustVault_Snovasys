import { describe, expect, it } from "vitest";
import {
  deriveTitleFromFilename,
  formatBytes,
  resolveAllowedMimeType,
  sanitizeFilename,
  validateDocumentDescription,
  validateDocumentTitle,
} from "@/lib/documents";

describe("Document Validation & Helper Functions", () => {
  it("resolves allowed MIME types including Windows CSV/TXT fallbacks", () => {
    expect(resolveAllowedMimeType("application/pdf", "report.pdf")).toBe(
      "application/pdf"
    );
    expect(
      resolveAllowedMimeType("application/vnd.ms-excel", "export.csv")
    ).toBe("text/csv");
    expect(resolveAllowedMimeType("", "notes.txt")).toBe("text/plain");
    expect(resolveAllowedMimeType("application/x-msdownload", "evil.exe")).toBeNull();
  });

  it("sanitizes filenames and derives readable titles", () => {
    expect(sanitizeFilename("../../secret report (final).pdf")).toBe(
      "secret_report_final_.pdf"
    );
    expect(deriveTitleFromFilename("q4_security-audit.pdf")).toBe(
      "q4 security audit"
    );
  });

  it("validates title and description bounds", () => {
    expect(validateDocumentTitle("   ")).not.toBeNull();
    expect(validateDocumentTitle("Q4 Audit")).toBeNull();
    expect(validateDocumentTitle("x".repeat(201))).not.toBeNull();
    expect(validateDocumentDescription("Valid notes")).toBeNull();
    expect(validateDocumentDescription("x".repeat(2001))).not.toBeNull();
  });

  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024 * 1024)).toBe("1.00 MB");
  });
});
