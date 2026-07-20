"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type {
  ListingReviewCaseStatus,
  Locale,
  SellerListingDto,
  SellerReviewHistoryDto,
} from "@kroybikroy/contracts";

import { privateApi, PrivateApiError } from "../lib/private-api";
import { createLatestRequestFence } from "../lib/latest-request-fence";
import { signInHref } from "../lib/return-to";

const copy = {
  en: {
    heading: "Listing review status",
    waiting: "Waiting for an operations reviewer. This listing remains private.",
    reviewing: "An assigned reviewer is reviewing the submitted version. It remains private.",
    revise: "Update the listing using the governed request below, then preview and resubmit it.",
    rejected: "This listing was not approved for publication and remains private.",
    appeal: "Appeals are not available in this slice.",
    preparing: "Approved — preparing public listing",
    published: "Published",
    history: "Review-cycle history",
    edit: "Edit listing",
    preview: "Preview",
    publicListing: "View public listing",
    back: "All listings",
    cycle: "Cycle",
    submitted: "Submitted",
    started: "Review started",
    decided: "Decision recorded",
  },
  bn: {
    heading: "লিস্টিং পর্যালোচনার অবস্থা",
    waiting: "অপারেশনস পর্যালোচকের অপেক্ষায়। লিস্টিংটি ব্যক্তিগত আছে।",
    reviewing: "নির্ধারিত পর্যালোচক জমা দেওয়া সংস্করণটি দেখছেন। এটি ব্যক্তিগত আছে।",
    revise: "নিচের নির্ধারিত অনুরোধ অনুযায়ী লিস্টিং সংশোধন করে প্রিভিউ ও পুনরায় জমা দিন।",
    rejected: "লিস্টিংটি প্রকাশের অনুমোদন পায়নি এবং ব্যক্তিগত আছে।",
    appeal: "এই ধাপে আপিলের সুবিধা নেই।",
    preparing: "অনুমোদিত — পাবলিক লিস্টিং প্রস্তুত হচ্ছে",
    published: "প্রকাশিত",
    history: "পর্যালোচনা চক্রের ইতিহাস",
    edit: "লিস্টিং সম্পাদনা",
    preview: "প্রিভিউ",
    publicListing: "পাবলিক লিস্টিং দেখুন",
    back: "সব লিস্টিং",
    cycle: "চক্র",
    submitted: "জমা দেওয়া হয়েছে",
    started: "পর্যালোচনা শুরু",
    decided: "সিদ্ধান্ত রেকর্ড হয়েছে",
  },
} as const;

const statusLabels: Record<
  Locale,
  Record<SellerListingDto["status"] | ListingReviewCaseStatus, string>
> = {
  en: {
    DRAFT: "Draft",
    SUBMITTED: "Submitted",
    QUEUED: "Queued",
    CLAIMED: "Claimed",
    IN_REVIEW: "In review",
    NEEDS_REVISION: "Needs revision",
    REJECTED: "Rejected",
    APPROVED: "Approved",
    PUBLISHED: "Published",
    CANCELLED: "Cancelled",
  },
  bn: {
    DRAFT: "খসড়া",
    SUBMITTED: "জমা দেওয়া হয়েছে",
    QUEUED: "সারিতে আছে",
    CLAIMED: "পর্যালোচক নিয়েছেন",
    IN_REVIEW: "পর্যালোচনাধীন",
    NEEDS_REVISION: "সংশোধন প্রয়োজন",
    REJECTED: "প্রত্যাখ্যাত",
    APPROVED: "অনুমোদিত",
    PUBLISHED: "প্রকাশিত",
    CANCELLED: "বাতিল",
  },
};

function statusMessage(listing: SellerListingDto, locale: Locale): string {
  const t = copy[locale];
  if (listing.status === "SUBMITTED") return t.waiting;
  if (listing.status === "IN_REVIEW") return t.reviewing;
  if (listing.status === "NEEDS_REVISION") return t.revise;
  if (listing.status === "REJECTED") return t.rejected;
  if (listing.status === "PUBLISHED") {
    return listing.publicationProcessingState === "PUBLISHED" ? t.published : t.preparing;
  }
  return locale === "bn" ? "লিস্টিংটি এখনো ড্রাফট।" : "This listing is still a draft.";
}

export function SellerReviewStatus({ listingId, locale }: { listingId: string; locale: Locale }) {
  const t = copy[locale];
  const router = useRouter();
  const [listing, setListing] = useState<SellerListingDto | null>(null);
  const [history, setHistory] = useState<SellerReviewHistoryDto | null>(null);
  const [error, setError] = useState("");
  const requestFence = useRef(createLatestRequestFence());

  async function load() {
    const request = requestFence.current.begin();
    try {
      const [nextListing, nextHistory] = await Promise.all([
        privateApi<SellerListingDto>(`/seller/listings/${encodeURIComponent(listingId)}`),
        privateApi<SellerReviewHistoryDto>(
          `/seller/listings/${encodeURIComponent(listingId)}/review-history`,
        ),
      ]);
      if (!requestFence.current.isCurrent(request)) return;
      setListing(nextListing);
      setHistory(nextHistory);
      setError("");
    } catch (caught) {
      if (!requestFence.current.isCurrent(request)) return;
      if (caught instanceof PrivateApiError && caught.status === 401) {
        router.replace(signInHref(locale, `/seller/listings/${listingId}?lang=${locale}`));
      } else {
        setError(
          locale === "bn" ? "লিস্টিংয়ের অবস্থা লোড করা যায়নি।" : "Could not load listing status.",
        );
      }
    }
  }

  useEffect(() => {
    void load();
    return () => requestFence.current.invalidate();
  }, [listingId]);

  useEffect(() => {
    if (listing?.publicationProcessingState !== "PREPARING_PUBLICATION") return;
    let cancelled = false;
    let timer: number;
    function poll() {
      void load().finally(() => {
        if (!cancelled) timer = window.setTimeout(poll, 2_000);
      });
    }
    timer = window.setTimeout(poll, 2_000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [listing?.publicationProcessingState]);

  if (error)
    return (
      <p className="form-error" role="alert">
        {error}
      </p>
    );
  if (!listing || !history)
    return <p aria-live="polite">{locale === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>;

  const notice = listing.latestReviewNotice;
  return (
    <section className="private-card wide-card seller-review-status">
      <div className="section-heading-row">
        <div>
          <span className="demo-label">Demonstration data</span>
          <p className="step-kicker">REVIEW CYCLE {listing.currentCycleNumber ?? "—"}</p>
          <h1>{t.heading}</h1>
        </div>
        <span className={`status-pill ${listing.status.toLowerCase()}`}>
          {statusLabels[locale][listing.status]}
        </span>
      </div>

      <div className="status-summary" aria-live="polite">
        <strong>{statusMessage(listing, locale)}</strong>
        <p>{listing.title[locale] || listing.title.en || listing.title.bn}</p>
      </div>

      {notice ? (
        <section className="review-notice" aria-labelledby="review-notice-title">
          <p className="step-kicker">{notice.reasonCode}</p>
          <h2 id="review-notice-title">{notice.title[locale]}</h2>
          <p>{notice.explanation[locale]}</p>
        </section>
      ) : null}

      {listing.status === "REJECTED" ? (
        <p className="slice-notice">
          <strong>{t.appeal}</strong>
        </p>
      ) : null}

      <div className="sticky-actions">
        <Link className="secondary-action" href={`/seller/listings?lang=${locale}`}>
          {t.back}
        </Link>
        {listing.status === "NEEDS_REVISION" || listing.status === "DRAFT" ? (
          <>
            <Link className="secondary-action" href={`/post/${listing.id}?lang=${locale}`}>
              {t.edit}
            </Link>
            <Link className="primary-action" href={`/post/${listing.id}/preview?lang=${locale}`}>
              {t.preview}
            </Link>
          </>
        ) : null}
        {listing.status === "PUBLISHED" && listing.publicSlug ? (
          <Link className="primary-action" href={`/listing/${listing.publicSlug}?lang=${locale}`}>
            {t.publicListing}
          </Link>
        ) : null}
      </div>

      <section className="review-history" aria-labelledby="review-history-title">
        <h2 id="review-history-title">{t.history}</h2>
        <ol>
          {history.cycles.map((cycle) => (
            <li key={cycle.cycleNumber}>
              <strong>
                {t.cycle} {cycle.cycleNumber} — {statusLabels[locale][cycle.status]}
              </strong>
              <span>
                {t.submitted}:{" "}
                {new Date(cycle.submittedAt).toLocaleString(locale === "bn" ? "bn-BD" : "en-BD")}
              </span>
              {cycle.startedAt ? (
                <span>
                  {t.started}:{" "}
                  {new Date(cycle.startedAt).toLocaleString(locale === "bn" ? "bn-BD" : "en-BD")}
                </span>
              ) : null}
              {cycle.decision ? (
                <span>
                  {t.decided}: {cycle.decision.title[locale]}
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </section>
    </section>
  );
}
