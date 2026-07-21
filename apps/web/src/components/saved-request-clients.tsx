"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type SyntheticEvent } from "react";

import type {
  InteractionRequestDto,
  InteractionRequestPageDto,
  InteractionRequestType,
  Locale,
  PublicListingDto,
  SavedListingDto,
  SavedListingPageDto,
  SavedListingStatusDto,
  SellerLeadPageDto,
} from "@kroybikroy/contracts";

import { idempotencyKey, privateApi, PrivateApiError } from "../lib/private-api";
import { signInHref } from "../lib/return-to";
import { ListingCard } from "./listing-card";

const labels = {
  en: {
    demo: "Demonstration data",
    saved: "Saved listings",
    savedEmpty: "You have not saved any listings yet.",
    unavailable: "This saved listing is no longer publicly available.",
    remove: "Remove",
    save: "Save",
    savedAction: "Saved",
    requests: "Your requests",
    requestsEmpty: "You have not sent a marketplace request yet.",
    leads: "Seller leads",
    leadsEmpty: "No buyer requests are waiting for this seller account.",
    message: "Open messages",
    note: "Private note (optional)",
    send: "Send request",
    cancel: "Cancel request",
    accept: "Accept",
    decline: "Decline",
    propose: "Propose another time",
    start: "Start time",
    end: "End time",
    retry: "Try again",
    loading: "Loading…",
    signIn: "Sign in to continue",
  },
  bn: {
    demo: "ডেমোনস্ট্রেশন তথ্য",
    saved: "সংরক্ষিত তালিকা",
    savedEmpty: "আপনি এখনো কোনো তালিকা সংরক্ষণ করেননি।",
    unavailable: "সংরক্ষিত তালিকাটি এখন আর প্রকাশ্যে পাওয়া যাচ্ছে না।",
    remove: "সরান",
    save: "সংরক্ষণ করুন",
    savedAction: "সংরক্ষিত",
    requests: "আপনার অনুরোধ",
    requestsEmpty: "আপনি এখনো কোনো মার্কেটপ্লেস অনুরোধ পাঠাননি।",
    leads: "বিক্রেতার লিড",
    leadsEmpty: "এই বিক্রেতা অ্যাকাউন্টে কোনো ক্রেতার অনুরোধ নেই।",
    message: "বার্তা খুলুন",
    note: "ব্যক্তিগত নোট (ঐচ্ছিক)",
    send: "অনুরোধ পাঠান",
    cancel: "অনুরোধ বাতিল করুন",
    accept: "গ্রহণ করুন",
    decline: "প্রত্যাখ্যান করুন",
    propose: "অন্য সময় প্রস্তাব করুন",
    start: "শুরুর সময়",
    end: "শেষের সময়",
    retry: "আবার চেষ্টা করুন",
    loading: "লোড হচ্ছে…",
    signIn: "চালিয়ে যেতে সাইন ইন করুন",
  },
} as const;

const requestLabels: Record<Locale, Record<InteractionRequestType, string>> = {
  en: {
    CONTACT: "Contact seller",
    VISIT: "Request a visit",
    INSPECTION: "Request inspection",
    RENTAL: "Request rental",
  },
  bn: {
    CONTACT: "বিক্রেতার সাথে যোগাযোগ",
    VISIT: "দেখার অনুরোধ",
    INSPECTION: "পরিদর্শনের অনুরোধ",
    RENTAL: "ভাড়ার অনুরোধ",
  },
};

const stateLabels: Record<Locale, Record<InteractionRequestDto["state"], string>> = {
  en: {
    REQUESTED: "Requested",
    PROPOSED: "Alternative proposed",
    ACCEPTED: "Accepted",
    DECLINED: "Declined",
    CANCELLED: "Cancelled",
    EXPIRED: "Expired",
  },
  bn: {
    REQUESTED: "অনুরোধ করা হয়েছে",
    PROPOSED: "বিকল্প প্রস্তাবিত",
    ACCEPTED: "গৃহীত",
    DECLINED: "প্রত্যাখ্যাত",
    CANCELLED: "বাতিল",
    EXPIRED: "মেয়াদ শেষ",
  },
};

function errorText(error: unknown, locale: Locale): string {
  if (error instanceof PrivateApiError && error.status === 409) {
    return locale === "bn"
      ? "অবস্থা অন্য কোথাও পরিবর্তিত হয়েছে। তথ্য আবার লোড করুন।"
      : "This state changed elsewhere. Reload and try again.";
  }
  return locale === "bn"
    ? "অনুরোধটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।"
    : "We could not complete that request. Please try again.";
}

function usePrivateRedirect(locale: Locale, returnTo: string) {
  const router = useRouter();
  return (error: unknown) => {
    if (error instanceof PrivateApiError && error.status === 401) {
      router.replace(signInHref(locale, returnTo));
      return;
    }
    throw error;
  };
}

export function SavedListingGrid({
  listings,
  locale,
}: {
  listings: PublicListingDto[];
  locale: Locale;
}) {
  const t = labels[locale];
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const ids = useMemo(() => listings.map(({ id }) => id), [listings]);

  useEffect(() => {
    if (ids.length === 0) return;
    void privateApi<{ items: SavedListingStatusDto[] }>(
      `/saved-listings/status?listingIds=${encodeURIComponent(ids.join(","))}`,
    )
      .then(({ items }) => {
        setSaved(new Set(items.filter((item) => item.saved).map((item) => item.listingId)));
        setAuthenticated(true);
      })
      .catch((error: unknown) => {
        if (error instanceof PrivateApiError && error.status === 401) setAuthenticated(false);
      });
  }, [ids.join(",")]);

  async function toggle(listingId: string) {
    const isSaved = saved.has(listingId);
    await privateApi(`/saved-listings/${encodeURIComponent(listingId)}`, {
      method: isSaved ? "DELETE" : "PUT",
    });
    setSaved((current) => {
      const next = new Set(current);
      if (isSaved) next.delete(listingId);
      else next.add(listingId);
      return next;
    });
  }

  return (
    <div className="listing-grid results-grid">
      {listings.map((listing) => (
        <div className="saved-card-wrap" key={listing.id}>
          <ListingCard listing={listing} locale={locale} />
          {authenticated === true ? (
            <button
              className="card-save-action"
              onClick={() => void toggle(listing.id)}
              type="button"
              aria-pressed={saved.has(listing.id)}
            >
              {saved.has(listing.id) ? `✓ ${t.savedAction}` : `♡ ${t.save}`}
            </button>
          ) : authenticated === false ? (
            <Link
              className="card-save-action"
              href={signInHref(locale, `/listing/${listing.slug}?lang=${locale}`)}
            >{`♡ ${t.save}`}</Link>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function ListingInteractionActions({
  listing,
  locale,
}: {
  listing: PublicListingDto;
  locale: Locale;
}) {
  const t = labels[locale];
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [saved, setSaved] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [note, setNote] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const allowed = listing.interactionPolicy?.allowedRequestTypes ?? ["CONTACT"];
  const primary =
    (["VISIT", "INSPECTION", "RENTAL", "CONTACT"] as InteractionRequestType[]).find((type) =>
      allowed.includes(type),
    ) ?? "CONTACT";
  const acceptsTime = listing.interactionPolicy?.requestedTimeTypes.includes(primary) ?? false;
  const returnTo = `/listing/${listing.slug}?lang=${locale}`;

  useEffect(() => {
    void privateApi<{ items: SavedListingStatusDto[] }>(
      `/saved-listings/status?listingIds=${encodeURIComponent(listing.id)}`,
    )
      .then(({ items }) => {
        setSaved(items[0]?.saved ?? false);
        setAuthenticated(true);
      })
      .catch((caught: unknown) => {
        if (caught instanceof PrivateApiError && caught.status === 401) setAuthenticated(false);
      });
  }, [listing.id]);

  async function toggleSave() {
    if (!authenticated) {
      router.push(signInHref(locale, returnTo));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await privateApi(`/saved-listings/${encodeURIComponent(listing.id)}`, {
        method: saved ? "DELETE" : "PUT",
      });
      setSaved(!saved);
    } catch (caught) {
      setError(errorText(caught, locale));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authenticated) {
      router.push(signInHref(locale, returnTo));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await privateApi<InteractionRequestDto>("/interaction-requests", {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({
          listingId: listing.id,
          requestType: primary,
          ...(note.trim() ? { note } : {}),
          ...(acceptsTime && start && end
            ? {
                requestedStartAt: new Date(start).toISOString(),
                requestedEndAt: new Date(end).toISOString(),
              }
            : {}),
        }),
      });
      router.push(`/account/requests/${created.id}?lang=${locale}`);
    } catch (caught) {
      setError(errorText(caught, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="listing-interaction-actions">
      <button
        className="secondary-action"
        disabled={busy}
        onClick={() => void toggleSave()}
        type="button"
        aria-pressed={saved}
      >
        {saved ? `✓ ${t.savedAction}` : `♡ ${t.save}`}
      </button>
      <button
        className="primary-action"
        onClick={() =>
          authenticated === false
            ? router.push(signInHref(locale, returnTo))
            : setShowForm((value) => !value)
        }
        type="button"
      >
        {requestLabels[locale][primary]}
      </button>
      {showForm ? (
        <form className="private-form request-inline-form" onSubmit={(event) => void submit(event)}>
          <label>
            {t.note}
            <textarea
              maxLength={2000}
              onChange={(event) => setNote(event.target.value)}
              rows={4}
              value={note}
            />
          </label>
          {acceptsTime ? (
            <div className="two-column-form interaction-time-grid">
              <label>
                {t.start}
                <input
                  type="datetime-local"
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                />
              </label>
              <label>
                {t.end}
                <input
                  type="datetime-local"
                  value={end}
                  onChange={(event) => setEnd(event.target.value)}
                />
              </label>
            </div>
          ) : null}
          <button className="primary-action" disabled={busy} type="submit">
            {t.send}
          </button>
        </form>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <p className="privacy-inline">
        {locale === "bn"
          ? "ফোন বা ইমেইল প্রকাশ করা হয় না। অনুরোধ ও বার্তা ব্যক্তিগত থাকে।"
          : "Phone and email stay private. Requests and messages are visible only to participants."}
      </p>
    </div>
  );
}

function RequestRow({
  item,
  locale,
  seller = false,
}: {
  item: InteractionRequestDto;
  locale: Locale;
  seller?: boolean;
}) {
  return (
    <article className="interaction-row">
      <img src={item.listing.imagePath} alt="" width="112" height="84" />
      <div>
        <span className="status-pill">{stateLabels[locale][item.state]}</span>
        <h2>{item.listing[locale === "bn" ? "titleBn" : "titleEn"]}</h2>
        <p>
          {requestLabels[locale][item.requestType]} ·{" "}
          {item.listing[locale === "bn" ? "publicLocationBn" : "publicLocationEn"]}
        </p>
      </div>
      <Link
        className="secondary-action"
        href={`${seller ? "/seller/leads" : "/account/requests"}/${item.id}?lang=${locale}`}
      >
        {locale === "bn" ? "বিস্তারিত" : "Details"}
      </Link>
    </article>
  );
}

export function SavedListingsClient({ locale }: { locale: Locale }) {
  const t = labels[locale];
  const [items, setItems] = useState<SavedListingDto[] | null>(null);
  const redirect = usePrivateRedirect(locale, `/account/saved?lang=${locale}`);
  async function load() {
    try {
      setItems((await privateApi<SavedListingPageDto>("/saved-listings")).items);
    } catch (error) {
      redirect(error);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function remove(listingId: string) {
    await privateApi(`/saved-listings/${encodeURIComponent(listingId)}`, { method: "DELETE" });
    await load();
  }
  return (
    <section className="private-card wide-card interaction-page">
      <span className="demo-label">{t.demo}</span>
      <h1>{t.saved}</h1>
      {items === null ? (
        <p>{t.loading}</p>
      ) : items.length === 0 ? (
        <div className="interaction-empty">
          <p>{t.savedEmpty}</p>
          <Link className="primary-action" href={`/search?lang=${locale}`}>
            {locale === "bn" ? "তালিকা খুঁজুন" : "Browse listings"}
          </Link>
        </div>
      ) : (
        <div className="interaction-list">
          {items.map((item) =>
            item.availability === "AVAILABLE" && item.listing ? (
              <article className="interaction-row" key={item.id}>
                <img src={item.listing.imagePath} alt="" width="112" height="84" />
                <div>
                  <h2>{item.listing.title[locale]}</h2>
                  <p>{item.listing.publicLocation.label[locale]}</p>
                </div>
                <div className="row-actions">
                  <Link
                    className="secondary-action"
                    href={`/listing/${item.listing.slug}?lang=${locale}`}
                  >
                    {locale === "bn" ? "দেখুন" : "View"}
                  </Link>
                  <button
                    className="text-action"
                    onClick={() => void remove(item.listingId)}
                    type="button"
                  >
                    {t.remove}
                  </button>
                </div>
              </article>
            ) : (
              <article className="interaction-row unavailable-row" key={item.id}>
                <div aria-hidden="true" className="unavailable-mark">
                  !
                </div>
                <div>
                  <h2>{t.unavailable}</h2>
                  <p>{item.listingId}</p>
                </div>
                <button
                  className="text-action"
                  onClick={() => void remove(item.listingId)}
                  type="button"
                >
                  {t.remove}
                </button>
              </article>
            ),
          )}
        </div>
      )}
    </section>
  );
}

export function RequestsClient({ locale }: { locale: Locale }) {
  const t = labels[locale];
  const [items, setItems] = useState<InteractionRequestDto[] | null>(null);
  const redirect = usePrivateRedirect(locale, `/account/requests?lang=${locale}`);
  useEffect(() => {
    void privateApi<InteractionRequestPageDto>("/interaction-requests")
      .then((page) => setItems(page.items))
      .catch(redirect);
  }, []);
  return (
    <section className="private-card wide-card interaction-page">
      <span className="demo-label">{t.demo}</span>
      <h1>{t.requests}</h1>
      {items === null ? (
        <p>{t.loading}</p>
      ) : items.length === 0 ? (
        <p>{t.requestsEmpty}</p>
      ) : (
        <div className="interaction-list">
          {items.map((item) => (
            <RequestRow item={item} locale={locale} key={item.id} />
          ))}
        </div>
      )}
    </section>
  );
}

export function RequestDetailClient({
  locale,
  requestId,
  seller = false,
}: {
  locale: Locale;
  requestId: string;
  seller?: boolean;
}) {
  const t = labels[locale];
  const [item, setItem] = useState<InteractionRequestDto | null>(null);
  const [error, setError] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const redirect = usePrivateRedirect(
    locale,
    `${seller ? "/seller/leads" : "/account/requests"}/${requestId}?lang=${locale}`,
  );
  const path = seller ? `/seller/leads/${requestId}` : `/interaction-requests/${requestId}`;
  async function load() {
    try {
      setItem(await privateApi<InteractionRequestDto>(path));
    } catch (caught) {
      redirect(caught);
    }
  }
  useEffect(() => {
    void load();
  }, [requestId]);
  async function act(action: "ACCEPT" | "DECLINE" | "PROPOSE" | "CANCEL") {
    if (!item) return;
    setError("");
    try {
      const endpoint =
        action === "CANCEL"
          ? `/interaction-requests/${item.id}/cancel`
          : seller
            ? `/seller/leads/${item.id}/respond`
            : `/interaction-requests/${item.id}/respond`;
      await privateApi(endpoint, {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify(
          action === "CANCEL"
            ? { expectedVersion: item.version }
            : {
                action,
                expectedVersion: item.version,
                ...(action === "PROPOSE" && start && end
                  ? {
                      proposedStartAt: new Date(start).toISOString(),
                      proposedEndAt: new Date(end).toISOString(),
                    }
                  : {}),
              },
        ),
      });
      await load();
    } catch (caught) {
      setError(errorText(caught, locale));
    }
  }
  if (!item)
    return (
      <section className="private-card">
        <p>{t.loading}</p>
      </section>
    );
  return (
    <section className="private-card wide-card interaction-page">
      <span className="demo-label">{t.demo}</span>
      <div className="request-detail-heading">
        <div>
          <span className="status-pill">{stateLabels[locale][item.state]}</span>
          <h1>{item.listing[locale === "bn" ? "titleBn" : "titleEn"]}</h1>
          <p>
            {requestLabels[locale][item.requestType]} ·{" "}
            {item.listing[locale === "bn" ? "publicLocationBn" : "publicLocationEn"]}
          </p>
        </div>
        <img src={item.listing.imagePath} alt="" width="180" height="120" />
      </div>
      {item.note ? (
        <div className="private-note">
          <strong>{t.note}</strong>
          <p>{item.note}</p>
        </div>
      ) : null}
      <ol className="state-timeline">
        {item.transitions.map((transition) => (
          <li key={transition.id}>
            <strong>{stateLabels[locale][transition.nextState]}</strong>
            <span>
              {new Date(transition.occurredAt).toLocaleString(locale === "bn" ? "bn-BD" : "en-BD")}
            </span>
          </li>
        ))}
      </ol>
      <div className="action-row">
        {item.permittedActions.includes("CANCEL") ? (
          <button className="secondary-action" onClick={() => void act("CANCEL")} type="button">
            {t.cancel}
          </button>
        ) : null}
        {item.permittedActions.includes("ACCEPT") ? (
          <button className="primary-action" onClick={() => void act("ACCEPT")} type="button">
            {t.accept}
          </button>
        ) : null}
        {item.permittedActions.includes("DECLINE") ? (
          <button className="secondary-action" onClick={() => void act("DECLINE")} type="button">
            {t.decline}
          </button>
        ) : null}
        <Link
          className="secondary-action"
          href={`/account/messages/${item.conversationId}?lang=${locale}`}
        >
          {t.message}
          {item.unreadMessageCount ? ` (${item.unreadMessageCount})` : ""}
        </Link>
      </div>
      {item.permittedActions.includes("PROPOSE") ? (
        <div className="proposal-panel">
          <div className="interaction-time-grid">
            <label>
              {t.start}
              <input
                type="datetime-local"
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            </label>
            <label>
              {t.end}
              <input
                type="datetime-local"
                value={end}
                onChange={(event) => setEnd(event.target.value)}
              />
            </label>
          </div>
          <button
            className="primary-action"
            disabled={!start || !end}
            onClick={() => void act("PROPOSE")}
            type="button"
          >
            {t.propose}
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

export function SellerLeadsClient({ locale }: { locale: Locale }) {
  const t = labels[locale];
  const [page, setPage] = useState<SellerLeadPageDto | null>(null);
  const redirect = usePrivateRedirect(locale, `/seller/leads?lang=${locale}`);
  async function load(cursor?: string) {
    try {
      const response = await privateApi<SellerLeadPageDto>(
        `/seller/leads${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      setPage((current) =>
        cursor && current
          ? { ...response, items: [...current.items, ...response.items] }
          : response,
      );
    } catch (error) {
      redirect(error);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="private-card wide-card interaction-page">
      <span className="demo-label">{t.demo}</span>
      <h1>{t.leads}</h1>
      {page === null ? (
        <p>{t.loading}</p>
      ) : page.items.length === 0 ? (
        <p>{t.leadsEmpty}</p>
      ) : (
        <div className="interaction-list">
          {page.items.map((item) => (
            <RequestRow item={item} locale={locale} seller key={item.id} />
          ))}
        </div>
      )}
      {page?.nextCursor ? (
        <button
          className="secondary-action"
          onClick={() => void load(page.nextCursor ?? undefined)}
          type="button"
        >
          {locale === "bn" ? "আরও দেখুন" : "Load more"}
        </button>
      ) : null}
    </section>
  );
}
