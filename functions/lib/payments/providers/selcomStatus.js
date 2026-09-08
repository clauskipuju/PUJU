export function mapSelcomStatus({
  result = "",
  resultcode = "",
  dataStatus = "",
} = {}) {
  const status = String(dataStatus || "").trim().toUpperCase();
  const outcome = String(result || "").trim().toUpperCase();
  const code = String(resultcode || "").trim();

  if (
    status === "ACCEPTED" ||
    outcome === "INPROGRESS" ||
    outcome === "AMBIGUOUS" ||
    code === "111" ||
    code === "927" ||
    code === "999"
  ) {
    return { status: "PENDING", rawStatus: status || outcome || code };
  }

  if (status === "FAILED" || outcome === "FAIL") {
    return { status: "FAILED", rawStatus: status || outcome || code };
  }

  if (outcome === "CANCELLED") {
    return { status: "CANCELLED", rawStatus: status || outcome };
  }

  if (outcome === "EXPIRED") {
    return { status: "EXPIRED", rawStatus: status || outcome };
  }

  if (outcome === "REFUNDED") {
    return { status: "REFUNDED", rawStatus: status || outcome };
  }

  if (status === "COMPLETED" || outcome === "SUCCESS" || code === "000") {
    return { status: "SUCCESS", rawStatus: status || outcome || code };
  }

  return { status: "PENDING", rawStatus: status || outcome || code || "" };
}

export function sanitizeSelcomWebhookPayload(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" };
  }

  const merchantRef = String(body.reference_id || body.transId || "").trim();
  if (!merchantRef) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" };
  }

  const mapped = mapSelcomStatus({
    result: body.status || body.result,
    resultcode: body.resultcode,
    dataStatus: body.data?.status || "",
  });

  return {
    ok: true,
    reason: null,
    merchantRef,
    providerRef: String(body.selcom_receipt || "").trim(),
    amount: body.amount == null ? null : Number(body.amount),
    incomingStatus: mapped.status,
    rawStatus: mapped.rawStatus,
  };
}
