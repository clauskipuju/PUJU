import { useEffect, useState } from "react";
import {
  formatPhoneForTel,
  formatPhoneForWhatsApp,
  isSafeTelHref,
} from "../utils/phone";
import { resolveListingContactForDisplay } from "../utils/payments/revealClient";
import { formatSubscriptionPrice } from "../../functions/lib/payments/settings.js";
import { useAuth } from "../context/AuthContext";

export default function ListingContactPanel({
  houseId,
  fallbackPhone = "",
  fallbackWhatsapp = "",
  isListingOwner = false,
  canStartChat = false,
  startingChat = false,
  onStartChat,
  t,
}) {
  const { role } = useAuth();
  const [state, setState] = useState({
    loading: true,
    error: "",
    contact: null,
    locked: false,
    settings: null,
  });

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!houseId) {
        setState({
          loading: false,
          error: "",
          contact: null,
          locked: true,
          settings: null,
        });
        return;
      }

      setState((prev) => ({ ...prev, loading: true, error: "" }));
      const result = await resolveListingContactForDisplay({
        houseId,
        viewerRole: role,
        isListingOwner,
        fallbackContact: isListingOwner
          ? {
              phone: fallbackPhone,
              whatsapp: fallbackWhatsapp,
            }
          : null,
      });
      if (cancelled) {
        return;
      }

      if (!result.ok) {
        setState({
          loading: false,
          error: result.error || t("pay.settingsFail"),
          contact: null,
          locked: true,
          settings: null,
        });
        return;
      }

      const data = result.data || {};
      setState({
        loading: false,
        error: "",
        contact: data.locked
          ? null
          : { phone: data.phone || "", whatsapp: data.whatsapp || "" },
        locked: Boolean(data.locked),
        settings: data,
      });
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [houseId, fallbackPhone, fallbackWhatsapp, t, role, isListingOwner]);

  const chatButton = canStartChat ? (
    <button
      type="button"
      className="puju-btn puju-btn--purple"
      disabled={state.locked || startingChat || !onStartChat}
      onClick={state.locked ? undefined : onStartChat}
    >
      💬 {startingChat ? t("chat.starting") : t("details.chatOwner")}
    </button>
  ) : null;

  if (state.loading) {
    return <p className="listing-contact-status">{t("pay.contactLoading")}</p>;
  }

  if (state.error) {
    return <p className="listing-contact-status">{state.error}</p>;
  }

  if (state.locked) {
    const price = formatSubscriptionPrice(state.settings || {});
    const priceLabel = t("pay.pricePeriod", {
      currency: price.currency,
      price: price.price.toLocaleString("en-US"),
      days: price.periodDays,
    });
    return (
      <div className="listing-contact-locked">
        <p className="listing-contact-locked-title">🔒 {t("pay.lockedTitle")}</p>
        <p>{t("pay.payToConnect")}</p>
        <p className="listing-contact-price">{priceLabel}</p>
        <div className="puju-btn-row">
          <button type="button" className="puju-btn puju-btn--primary" disabled>
            {t("pay.unlockContact")}
          </button>
          <button type="button" className="puju-btn puju-btn--outline" disabled>
            💬 WhatsApp
          </button>
          {canStartChat ? (
            <button type="button" className="puju-btn puju-btn--purple" disabled>
              💬 {t("details.chatOwner")}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const phone = state.contact?.phone || "";
  const whatsapp = formatPhoneForWhatsApp(state.contact?.whatsapp || phone);

  return (
    <>
      <p>
        {phone
          ? `📞 ${phone}`
          : `📞 ${t("details.noPhone")}`}
      </p>
      <div className="puju-btn-row">
        {phone && isSafeTelHref(phone) ? (
          <a
            href={`tel:${formatPhoneForTel(phone)}`}
            className="puju-btn puju-btn--primary"
          >
            📞 {t("details.call")}
          </a>
        ) : (
          <button type="button" className="puju-btn puju-btn--outline" disabled>
            📞 {t("details.phoneUnavailable")}
          </button>
        )}
        {whatsapp ? (
          <a
            href={`https://wa.me/${whatsapp}`}
            target="_blank"
            rel="noreferrer"
            className="puju-btn puju-btn--success"
          >
            💬 WhatsApp
          </a>
        ) : (
          <button type="button" className="puju-btn puju-btn--outline" disabled>
            💬 {t("details.whatsappUnavailable")}
          </button>
        )}
        {chatButton}
      </div>
    </>
  );
}
