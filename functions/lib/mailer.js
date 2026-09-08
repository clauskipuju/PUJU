export const DEFAULT_MAIL_FROM = "KIPUJU <no-reply@kipuju.co.tz>";

export function normalizeRecipientEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function isDeliverableEmail(value) {
  const email = normalizeRecipientEmail(value);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function resolveMailerConfig(env = process.env) {
  const from = String(env.MAIL_FROM || env.RESEND_FROM || DEFAULT_MAIL_FROM).trim();
  const resendKey = String(env.RESEND_API_KEY || "").trim();
  const smtpHost = String(env.MAIL_SMTP_HOST || "").trim();
  const smtpPort = Number(env.MAIL_SMTP_PORT || 587);
  const smtpUser = String(env.MAIL_SMTP_USER || "").trim();
  const smtpPass = String(env.MAIL_SMTP_PASS || "").trim();

  if (resendKey) {
    return {
      provider: "resend",
      from,
      apiKey: resendKey,
    };
  }

  if (smtpHost && smtpUser && smtpPass) {
    return {
      provider: "smtp",
      from,
      host: smtpHost,
      port: Number.isFinite(smtpPort) ? smtpPort : 587,
      user: smtpUser,
      pass: smtpPass,
    };
  }

  return {
    provider: "none",
    from,
    reason: "missing_mail_config",
  };
}

export function summarizeMailResults(results = []) {
  const accepted = [];
  const failed = [];

  for (const item of results) {
    if (item?.ok) {
      accepted.push(item);
    } else {
      failed.push(item);
    }
  }

  return {
    acceptedCount: accepted.length,
    failedCount: failed.length,
    failures: failed.slice(0, 20).map((item) => ({
      email: item.email || "",
      reason: item.reason || "send_failed",
    })),
  };
}

export function buildBroadcastEmailContent({
  title,
  message,
  appUrl = "https://kipuju.co.tz",
} = {}) {
  const safeTitle = String(title || "KIPUJU").trim();
  const safeMessage = String(message || "").trim();
  const text = `${safeTitle}\n\n${safeMessage}\n\nKIPUJU\n${appUrl}`;
  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
      <tr>
        <td style="padding:24px 24px 8px;font-size:20px;font-weight:700;color:#1d4ed8;">KIPUJU</td>
      </tr>
      <tr>
        <td style="padding:0 24px 12px;font-size:18px;font-weight:700;">${escapeHtml(safeTitle)}</td>
      </tr>
      <tr>
        <td style="padding:0 24px 24px;font-size:16px;line-height:1.5;white-space:pre-wrap;">${escapeHtml(safeMessage)}</td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject: safeTitle, text, html };
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendTransactionalEmail({
  config,
  to,
  subject,
  html,
  text,
  fetchImpl = fetch,
  smtpSendImpl,
} = {}) {
  const email = normalizeRecipientEmail(to);
  if (!isDeliverableEmail(email)) {
    return { ok: false, email, reason: "invalid_recipient" };
  }

  if (!config || config.provider === "none") {
    return { ok: false, email, reason: "not_configured" };
  }

  if (config.provider === "resend") {
    try {
      const response = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: config.from,
          to: [email],
          subject,
          html,
          text,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        return {
          ok: false,
          email,
          reason: body?.message || `provider_${response.status}`,
        };
      }
      return {
        ok: true,
        email,
        providerId: body?.id || "",
      };
    } catch (error) {
      return {
        ok: false,
        email,
        reason: error?.message || "provider_network",
      };
    }
  }

  if (typeof smtpSendImpl !== "function") {
    return { ok: false, email, reason: "smtp_unavailable" };
  }

  try {
    const providerId = await smtpSendImpl({
      from: config.from,
      to: email,
      subject,
      html,
      text,
      host: config.host,
      port: config.port,
      user: config.user,
      pass: config.pass,
    });
    return { ok: true, email, providerId: providerId || "" };
  } catch (error) {
    return {
      ok: false,
      email,
      reason: error?.message || "smtp_failed",
    };
  }
}
