import { describe, expect, it } from "vitest";
import {
  normalizeLanguage,
  translate,
  interpolate,
  DEFAULT_LANGUAGE,
  translations,
} from "./translations.js";

describe("normalizeLanguage", () => {
  it("defaults unknown values to Kiswahili", () => {
    expect(normalizeLanguage("sw")).toBe("sw");
    expect(normalizeLanguage("en")).toBe("en");
    expect(normalizeLanguage("fr")).toBe("sw");
    expect(normalizeLanguage("")).toBe("sw");
  });
});

describe("translate", () => {
  it("returns English and Kiswahili for the same key", () => {
    expect(translate("en", "nav.home")).toBe("Home");
    expect(translate("sw", "nav.home")).toBe("Nyumbani");
    expect(translate("en", "nav.latest")).toBe("Latest");
    expect(translate("sw", "nav.latest")).toBe("Mpya");
  });

  it("falls back to English then the key", () => {
    expect(translate("sw", "nav.home")).toBe("Nyumbani");
    expect(translate("en", "missing.key")).toBe("missing.key");
  });

  it("interpolates count variables", () => {
    expect(translate("en", "nav.unreadMessages", { count: 4 })).toBe(
      "4 unread messages"
    );
    expect(translate("en", "verifyEmail.bodyUnsent", { email: "a@b.com" })).toBe(
      "We could not send a verification email to a@b.com yet. Use Resend below, then check Inbox and Spam. You cannot use PUJU until this email is verified."
    );
    expect(translate("en", "register.verificationSendFail")).toContain(
      "could not be sent"
    );
    expect(translate("en", "settings.sounds")).toBe("Notification Sounds");
    expect(translate("sw", "settings.sounds")).toBe("Sauti za Taarifa");
  });
});

describe("interpolate", () => {
  it("replaces placeholders", () => {
    expect(interpolate("Hello {name}", { name: "Asha" })).toBe("Hello Asha");
  });
});

describe("default language", () => {
  it("is Kiswahili", () => {
    expect(DEFAULT_LANGUAGE).toBe("sw");
  });
});

describe("notification and about copy", () => {
  it("uses bilingual empty and delete strings", () => {
    expect(translate("en", "notifications.empty")).toBe("No notifications");
    expect(translate("sw", "notifications.empty")).toBe("Hakuna notifications");
    expect(translate("en", "notifications.deleteAll")).toBe("Delete All");
    expect(translate("sw", "notifications.deleteAll")).toBe("Futa Zote");
    expect(translate("en", "notifications.deleteAria")).toBe(
      "Delete notification"
    );
    expect(translate("sw", "notifications.deleteAria")).toBe(
      "Futa notification"
    );
    expect(translate("en", "notifications.loadFail")).toBe(
      "Could not load notifications."
    );
    expect(translate("en", "notifications.deleteAllTitle")).toBe(
      "Delete all notifications?"
    );
    expect(translate("sw", "notifications.deleteAllTitle")).toBe(
      "Futa notifications zote?"
    );
    expect(translate("en", "settings.password.title")).toBe("Change Password");
    expect(translate("sw", "settings.password.title")).toBe("Badilisha Nenosiri");
    expect(translate("en", "nav.adminDashboard")).toBe("Admin Dashboard");
    expect(translate("sw", "nav.adminDashboard")).toBe("Dashibodi ya Msimamizi");
    expect(translate("en", "admin.broadcast.title")).toBe(
      "Notifications / Broadcast"
    );
    expect(translate("en", "admin.broadcast.recipients")).toBe("Recipients");
    expect(translate("en", "admin.broadcast.recipientsAll")).toBe("All Users");
    expect(translate("en", "admin.broadcast.recipientsOwners")).toBe(
      "Owners Only"
    );
    expect(translate("en", "admin.broadcast.recipientsTenants")).toBe(
      "Tenants Only"
    );
    expect(translate("en", "admin.broadcast.recipientsAgents")).toBe(
      "Agents Only"
    );
    expect(translate("en", "admin.broadcast.recipientsCount", { count: 12 })).toBe(
      "Recipients count: 12"
    );
    expect(translate("en", "admin.broadcast.sendTenants")).toBe("Send to Tenants");
    expect(translate("en", "admin.broadcast.noRecipients")).toContain("Mpangaji");
    expect(translate("en", "admin.broadcast.sendFail")).toContain("not sent");
    expect(translate("sw", "admin.nav.broadcast")).toBe("Tangazo");
    expect(translate("sw", "admin.broadcast.recipients")).toBe("Wapokeaji");
    expect(translate("en", "about.whatYouCanDo")).toBe(
      "What you can do with PUJU"
    );
    expect(translate("sw", "about.whatYouCanDo")).toBe(
      "Mambo unayoweza kufanya kupitia PUJU"
    );
    expect(translate("en", "about.goalTitle")).toBe("Our goal");
    expect(translate("sw", "about.goalTitle")).toBe("Lengo letu");
    expect(translate("en", "home.dateAll")).toBe("All Posts");
    expect(translate("sw", "home.dateAll")).toBe("Chapisho Zote");
    expect(translate("en", "home.dateCustom")).toBe("Custom Date Range");
    expect(translate("sw", "home.dateCustom")).toBe("Kipindi Maalum");
    expect(translate("en", "admin.moderation.emptyPending")).toBe(
      "No pending properties"
    );
    expect(translate("sw", "admin.moderation.emptyPending")).toBe(
      "Hakuna nyumba zinazosubiri ukaguzi"
    );
    expect(translate("en", "admin.moderation.emptyReports")).toBe("No reports");
    expect(translate("sw", "admin.moderation.emptyReports")).toBe("Hakuna reports");
    expect(translate("en", "admin.moderation.emptyFlagged")).toBe(
      "No flagged properties"
    );
    expect(translate("sw", "admin.moderation.emptyFlagged")).toBe(
      "Hakuna nyumba zilizowekwa alama"
    );
    expect(translate("en", "admin.moderation.emptySearch")).toBe("No search results");
    expect(translate("sw", "admin.moderation.emptySearch")).toBe("Hakuna matokeo");
    expect(translate("en", "home.cmsFallback")).toBe(
      "Find your next home with KIPUJU"
    );
    expect(translate("sw", "home.cmsFallback")).toBe(
      "Tafuta nyumba yako inayofuata na KIPUJU"
    );
    expect(translate("en", "admin.cms.previewBanner")).toBe("ADMIN PREVIEW");
    expect(translate("en", "admin.appearance.title")).toBe(
      "Appearance / Page Manager"
    );
    expect(translate("sw", "admin.nav.appearance")).toBe("Muonekano");
    expect(translate("en", "houses.moderationRejected")).toBe(
      "This post cannot be published because it contains content that is not allowed on PUJU."
    );
    expect(translate("sw", "houses.moderationRejected")).toBe(
      "Posti hii haiwezi kuchapishwa kwa sababu ina maudhui ambayo hayaruhusiwi kwenye PUJU."
    );
    expect(translate("en", "latest.empty")).toBe("No properties yet.");
    expect(translate("sw", "latest.empty")).toBe("Hakuna nyumba bado.");
    expect(translate("en", "houses.moderationPending")).toBe(
      "Your property has been submitted and is waiting for moderation before it becomes visible."
    );
    expect(translate("sw", "houses.moderationPending")).toBe(
      "Nyumba yako imetumwa na inasubiri ukaguzi kabla haijaonekana kwa watumiaji."
    );
    expect(translate("en", "home.dateLastWeek")).toBe("Last Week");
    expect(translate("sw", "home.dateLastWeek")).toBe("Wiki Iliyopita");
    expect(translate("en", "chat.messageWriteFail")).toBe(
      "The message could not be saved. Please try again."
    );
    expect(translate("sw", "chat.messageWriteFail")).toBe(
      "Ujumbe haukuhifadhiwa. Jaribu tena."
    );
    expect(translate("en", "chat.imageUrlFail")).toContain("photo uploaded");
    expect(translate("en", "chat.imageOpen")).toBe("Open photo");
    expect(translate("sw", "chat.imageOpen")).toBe("Fungua picha");
    expect(translate("en", "chat.imageClose")).toBe("Close photo");
    expect(translate("sw", "chat.imageViewer")).toBe("Kitazama picha");
    expect(translate("en", "chat.conversationUpdateFail")).toContain(
      "conversation could not be updated"
    );
    expect(translate("en", "ownerRequests.resultNone")).toBe("No requests found");
    expect(translate("sw", "ownerRequests.resultNone")).toBe(
      "Hakuna maombi yaliyopatikana"
    );
    expect(translate("en", "home.clearFilters")).toBe("Clear filters");
    expect(translate("sw", "home.clearFilters")).toBe("Futa vichujio");
    expect(translate("en", "pay.subscription")).toBe("Subscription");
    expect(translate("sw", "pay.subscription")).toBe("Usajili");
    expect(translate("en", "pay.comingSoon")).toBe("Payments coming soon");
    expect(translate("en", "pay.contactFree")).toBe(
      "Contact access is currently free."
    );
    expect(translate("en", "pay.subscribeUnlock")).toContain("Subscribe to unlock");
    expect(translate("en", "pay.lockedTitle")).toBe("Contact details are locked");
    expect(translate("en", "pay.payToConnect")).toBe("Pay to connect with the owner");
    expect(translate("en", "pay.unlockContact")).toBe("Unlock Contact");
    expect(translate("en", "details.chatOwner")).toBe("Chat with Owner");
    expect(translate("en", "pay.pricePeriod", { currency: "TZS", price: "5,000", days: 30 })).toBe(
      "TZS 5,000 / 30 days"
    );
    expect(translate("en", "pay.notConfigured")).toBe("NOT CONFIGURED");
    expect(translate("en", "pay.liveDisabled")).toBe("DISABLED");
    expect(translate("en", "pay.sandbox")).toBe("SANDBOX");
    expect(translate("en", "pay.production")).toBe("PRODUCTION");
    expect(translate("en", "pay.providerSelcom")).toBe("Selcom");
    expect(translate("en", "pay.providerClickpesa")).toBe("ClickPesa");
    expect(translate("en", "admin.nav.payments")).toBe("Payments");
    expect(translate("en", "home.results", { count: 12 })).toBe("12 houses found");
    expect(translate("en", "home.indexFallback")).toContain("Firestore index");
    expect(translate("sw", "home.indexFallback")).toContain("Firestore index");
  });

  it("keeps English and Kiswahili keys in sync", () => {
    const enKeys = Object.keys(translations.en).sort();
    const swKeys = Object.keys(translations.sw).sort();
    expect(swKeys).toEqual(enKeys);
  });
});
