import { describe, expect, it } from "vitest";
import {
  formatPhoneForTel,
  formatPhoneForWhatsApp,
  isSafeMailtoAddress,
  isSafeTelHref,
  resolveOfferContactPhone,
  resolveOfferWhatsAppPhone,
} from "./phone.js";

describe("formatPhoneForWhatsApp", () => {
  it("converts local Tanzania numbers", () => {
    expect(formatPhoneForWhatsApp("0712345678")).toBe(
      "255712345678"
    );
  });

  it("keeps international numbers", () => {
    expect(formatPhoneForWhatsApp("255712345678")).toBe(
      "255712345678"
    );
  });
});

describe("formatPhoneForTel", () => {
  it("returns digits for tel links", () => {
    expect(formatPhoneForTel("0712 345 678")).toBe(
      "0712345678"
    );
  });

  it("rejects javascript and non-phone values for tel/mailto hrefs", () => {
    expect(isSafeTelHref("javascript:alert(1)")).toBe(false);
    expect(isSafeTelHref("0712345678")).toBe(true);
    expect(isSafeMailtoAddress("owner@example.com")).toBe(true);
    expect(isSafeMailtoAddress("owner@example.com\nBcc:evil@example.com")).toBe(false);
  });
});

describe("resolveOfferContactPhone", () => {
  it("prefers ownerPhone over house phone", () => {
    expect(
      resolveOfferContactPhone({
        ownerPhone: "0711111111",
        housePhone: "0722222222",
      })
    ).toBe("0711111111");
  });

  it("falls back to house phone", () => {
    expect(
      resolveOfferContactPhone({
        housePhone: "0722222222",
      })
    ).toBe("0722222222");
  });
});

describe("resolveOfferWhatsAppPhone", () => {
  it("prefers ownerWhatsApp", () => {
    expect(
      resolveOfferWhatsAppPhone({
        ownerWhatsApp: "0712345678",
        ownerPhone: "0799999999",
      })
    ).toBe("0712345678");
  });
});
