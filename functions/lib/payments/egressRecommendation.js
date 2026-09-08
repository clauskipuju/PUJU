/**
 * Recommended architecture for ClickPesa IP whitelisting with Cloud Functions.
 * Documentation / planning only — does not modify GCP networking.
 *
 * Official guidance: if any IP is whitelisted in ClickPesa, all other IPs
 * are denied. Cloud Functions gen2 egress is not a stable public IP by default.
 */

export const CLICKPESA_IP_WHITELIST_RECOMMENDATION = Object.freeze({
  phase: "6M",
  readOnly: true,
  clickpesaBehavior:
    "Empty whitelist accepts any IP. Adding one or more IPs blocks all others.",
  recommendedArchitecture: [
    "Provision a VPC connector for Cloud Functions (us-central1).",
    "Route Functions egress through Cloud NAT with a reserved static external IP.",
    "Configure payment functions (createTenantPayment, refreshPaymentStatus) to use the VPC connector egress.",
    "Register that static NAT IP in ClickPesa Settings → Developers → Whitelisted IP.",
    "Keep whitelist empty until the static egress IP is confirmed in production.",
    "Do not whitelist developer laptops if Collection API must only run from Functions.",
    "Remember: enabling ClickPesa IP whitelist disables API Explorer for the merchant.",
  ],
  webhookNote:
    "Inbound webhooks hit Cloud Functions public HTTPS; ClickPesa IP whitelist applies to outbound merchant API calls, not inbound webhook delivery.",
  doNotDoInThisPhase: [
    "Do not create VPC/NAT resources.",
    "Do not whitelist any IP in ClickPesa.",
    "Do not deploy networking changes.",
  ],
});

export function clickpesaEgressRecommendationSummary() {
  return CLICKPESA_IP_WHITELIST_RECOMMENDATION;
}
