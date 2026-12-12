import { describe, expect, it } from "vitest";
import {
  isValidEmail,
  isValidUuid,
  normalizeEmail,
  sanitizeRedirectPath,
  validateFullName,
  validatePassword,
} from "@/lib/validation";

describe("Auth & Input Validation Helpers", () => {
  it("normalizes and validates email addresses", () => {
    expect(normalizeEmail("  Alice@Example.COM ")).toBe("alice@example.com");
    expect(isValidEmail("alice@example.com")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);
    expect(isValidEmail("missing@tld")).toBe(false);
  });

  it("enforces password length rules", () => {
    expect(validatePassword("short")).not.toBeNull();
    expect(validatePassword("ValidPass123!")).toBeNull();
    expect(validatePassword("x".repeat(129))).not.toBeNull();
  });

  it("enforces full name bounds", () => {
    expect(validateFullName("A")).not.toBeNull();
    expect(validateFullName("Ada Lovelace")).toBeNull();
  });

  it("prevents open-redirect paths", () => {
    expect(sanitizeRedirectPath("/documents")).toBe("/documents");
    expect(sanitizeRedirectPath("https://evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath(null)).toBe("/dashboard");
  });

  it("validates UUID strings strictly", () => {
    expect(isValidUuid("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
    expect(isValidUuid("not-a-uuid")).toBe(false);
  });
});
