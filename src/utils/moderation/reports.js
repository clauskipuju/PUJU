export const REPORT_REASONS = [
  "inappropriate_image",
  "political",
  "scam",
  "wrong_info",
  "duplicate",
  "offensive",
  "not_property",
  "other",
];

export const REPORT_REASON_MESSAGE_KEYS = {
  inappropriate_image: "report.inappropriateImage",
  political: "report.political",
  scam: "report.scam",
  wrong_info: "report.wrongInfo",
  duplicate: "report.duplicate",
  offensive: "report.offensive",
  not_property: "report.notProperty",
  other: "report.other",
};

export function getReportDocumentId(propertyId, reporterId) {
  return `${String(propertyId || "").trim()}__${String(reporterId || "").trim()}`;
}

export function validateReport({
  propertyId,
  reporterId,
  reason,
  description = "",
} = {}) {
  if (!reporterId) {
    return { ok: false, reason: "login", messageKey: "details.reportLogin" };
  }

  if (!String(propertyId || "").trim()) {
    return { ok: false, reason: "property", messageKey: "details.reportFail" };
  }

  if (!REPORT_REASONS.includes(reason)) {
    return { ok: false, reason: "reason", messageKey: "details.reportFail" };
  }

  if (String(description || "").length > 1000) {
    return { ok: false, reason: "description", messageKey: "details.reportFail" };
  }

  return { ok: true, reason: null, messageKey: null };
}

export function isDuplicateReport(existingReports, { propertyId, reporterId } = {}) {
  const targetProperty = String(propertyId || "");
  const targetReporter = String(reporterId || "");

  return (existingReports || []).some((report) => {
    return (
      String(report.propertyId || "") === targetProperty &&
      String(report.reporterId || "") === targetReporter
    );
  });
}

export function buildReportRecord({
  propertyId,
  reporterId,
  reason,
  description = "",
  createdAt = new Date(),
} = {}) {
  const validation = validateReport({
    propertyId,
    reporterId,
    reason,
    description,
  });

  if (!validation.ok) {
    return { ok: false, ...validation, record: null, id: null };
  }

  return {
    ok: true,
    reason: null,
    messageKey: null,
    id: getReportDocumentId(propertyId, reporterId),
    record: {
      propertyId,
      reporterId,
      reason,
      description: String(description || "").trim(),
      createdAt,
      status: "open",
    },
  };
}
