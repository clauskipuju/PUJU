import { describe, expect, it } from "vitest";
import {
  REPORT_REASONS,
  buildReportRecord,
  getReportDocumentId,
  isDuplicateReport,
  validateReport,
} from "./reports.js";

describe("report validation", () => {
  it("accepts a complete report payload", () => {
    const result = validateReport({
      propertyId: "house-1",
      reporterId: "user-1",
      reason: "scam",
      description: "Asked for a deposit before viewing.",
    });

    expect(result).toEqual({ ok: true, reason: null, messageKey: null });
    expect(REPORT_REASONS).toContain("inappropriate_image");
    expect(REPORT_REASONS).toContain("not_property");
  });

  it("rejects missing reporter, property, or reason", () => {
    expect(
      validateReport({ propertyId: "house-1", reason: "scam" }).ok
    ).toBe(false);
    expect(
      validateReport({ reporterId: "user-1", reason: "scam" }).ok
    ).toBe(false);
    expect(
      validateReport({
        propertyId: "house-1",
        reporterId: "user-1",
        reason: "not-a-reason",
      }).ok
    ).toBe(false);
  });
});

describe("duplicate report prevention", () => {
  it("builds a stable report id and record", () => {
    const built = buildReportRecord({
      propertyId: "house-1",
      reporterId: "user-1",
      reason: "political",
      createdAt: new Date("2026-08-19T10:00:00.000Z"),
    });

    expect(built.ok).toBe(true);
    expect(built.id).toBe(getReportDocumentId("house-1", "user-1"));
    expect(built.record).toMatchObject({
      propertyId: "house-1",
      reporterId: "user-1",
      reason: "political",
      status: "open",
    });
  });

  it("detects an existing report from the same user for the same property", () => {
    const existing = [
      { propertyId: "house-1", reporterId: "user-1", status: "open" },
    ];

    expect(
      isDuplicateReport(existing, { propertyId: "house-1", reporterId: "user-1" })
    ).toBe(true);
    expect(
      isDuplicateReport(existing, { propertyId: "house-1", reporterId: "user-2" })
    ).toBe(false);
  });
});
