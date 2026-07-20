"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type SyntheticEvent } from "react";

import type {
  Locale,
  MatchingRequirementPageDto,
  PublicCategoryDto,
  PublicLocationDto,
  RequirementDto,
  RequirementPageDto,
  RequirementVisibility,
} from "@kroybikroy/contracts";

import { idempotencyKey, privateApi, PrivateApiError } from "../lib/private-api";
import { signInHref } from "../lib/return-to";

const copy = {
  en: {
    demo: "Demonstration data",
    requirements: "Your requirements",
    new: "Post a requirement",
    empty: "No requirements yet. Start privately and share only when you choose.",
    category: "Category",
    location: "Canonical location",
    descendants: "Include nearby descendant areas",
    minimum: "Minimum budget (paisa)",
    maximum: "Maximum budget (paisa)",
    period: "Price period",
    descriptionEn: "Description in English",
    descriptionBn: "Description in Bangla",
    expiry: "Expiry",
    visibility: "Visibility",
    private: "Private — only you",
    matching: "Matching sellers — qualified inventory only",
    create: "Save private draft",
    activate: "Activate",
    pause: "Pause",
    close: "Close",
    edit: "Save changes",
    loading: "Loading…",
    matches: "Matching buyer requirements",
    noMatches: "No shared requirements match your currently public inventory.",
    privacy:
      "Sellers receive only this safe requirement context. Your phone and email are never included.",
  },
  bn: {
    demo: "ডেমোনস্ট্রেশন তথ্য",
    requirements: "আপনার চাহিদা",
    new: "চাহিদা পোস্ট করুন",
    empty: "এখনো কোনো চাহিদা নেই। ব্যক্তিগতভাবে শুরু করুন, ইচ্ছা হলে শেয়ার করুন।",
    category: "ক্যাটাগরি",
    location: "ক্যানোনিক্যাল লোকেশন",
    descendants: "নিকটবর্তী অধীন এলাকা অন্তর্ভুক্ত করুন",
    minimum: "সর্বনিম্ন বাজেট (পয়সা)",
    maximum: "সর্বোচ্চ বাজেট (পয়সা)",
    period: "মূল্যের সময়কাল",
    descriptionEn: "ইংরেজি বিবরণ",
    descriptionBn: "বাংলা বিবরণ",
    expiry: "মেয়াদ",
    visibility: "দৃশ্যমানতা",
    private: "ব্যক্তিগত — শুধু আপনি",
    matching: "মিল থাকা বিক্রেতা — শুধু যোগ্য ইনভেন্টরি",
    create: "ব্যক্তিগত খসড়া সংরক্ষণ করুন",
    activate: "সক্রিয় করুন",
    pause: "বিরতি দিন",
    close: "বন্ধ করুন",
    edit: "পরিবর্তন সংরক্ষণ করুন",
    loading: "লোড হচ্ছে…",
    matches: "মিল থাকা ক্রেতার চাহিদা",
    noMatches: "আপনার বর্তমান প্রকাশ্য ইনভেন্টরির সাথে কোনো শেয়ার করা চাহিদা মেলেনি।",
    privacy:
      "বিক্রেতা শুধু এই নিরাপদ চাহিদার তথ্য দেখেন। আপনার ফোন ও ইমেইল কখনো অন্তর্ভুক্ত হয় না।",
  },
} as const;

const stateLabels: Record<Locale, Record<RequirementDto["state"], string>> = {
  en: { DRAFT: "Draft", ACTIVE: "Active", PAUSED: "Paused", CLOSED: "Closed", EXPIRED: "Expired" },
  bn: { DRAFT: "খসড়া", ACTIVE: "সক্রিয়", PAUSED: "বিরত", CLOSED: "বন্ধ", EXPIRED: "মেয়াদ শেষ" },
};

function unauthorized(
  error: unknown,
  locale: Locale,
  returnTo: string,
  router: ReturnType<typeof useRouter>,
) {
  if (error instanceof PrivateApiError && error.status === 401)
    router.replace(signInHref(locale, returnTo));
}

function RequirementRow({ item, locale }: { item: RequirementDto; locale: Locale }) {
  return (
    <article className="requirement-row">
      <div>
        <span className="status-pill">{stateLabels[locale][item.state]}</span>
        <h2>{item.descriptionEn || item.descriptionBn}</h2>
        <p>
          {item.locationLabelEn} · BDT {item.budgetMinimumMinor}–{item.budgetMaximumMinor}
        </p>
        <small>
          {item.visibility === "PRIVATE" ? copy[locale].private : copy[locale].matching}
        </small>
      </div>
      <Link className="secondary-action" href={`/account/requirements/${item.id}?lang=${locale}`}>
        {locale === "bn" ? "বিস্তারিত" : "Details"}
      </Link>
    </article>
  );
}

export function RequirementsClient({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const router = useRouter();
  const [items, setItems] = useState<RequirementDto[] | null>(null);
  useEffect(() => {
    void privateApi<RequirementPageDto>("/requirements")
      .then((page) => setItems(page.items))
      .catch((error: unknown) =>
        unauthorized(error, locale, `/account/requirements?lang=${locale}`, router),
      );
  }, []);
  return (
    <section className="private-card wide-card interaction-page">
      <span className="demo-label">{t.demo}</span>
      <div className="section-heading-row">
        <h1>{t.requirements}</h1>
        <Link className="primary-action" href={`/account/requirements/new?lang=${locale}`}>
          {t.new}
        </Link>
      </div>
      {items === null ? (
        <p>{t.loading}</p>
      ) : items.length === 0 ? (
        <p>{t.empty}</p>
      ) : (
        <div className="requirement-list">
          {items.map((item) => (
            <RequirementRow item={item} locale={locale} key={item.id} />
          ))}
        </div>
      )}
    </section>
  );
}

export function RequirementFormClient({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const router = useRouter();
  const [categories, setCategories] = useState<PublicCategoryDto[]>([]);
  const [locations, setLocations] = useState<PublicLocationDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [descendants, setDescendants] = useState(true);
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [period, setPeriod] = useState("FIXED");
  const [descriptionEn, setDescriptionEn] = useState("");
  const [descriptionBn, setDescriptionBn] = useState("");
  const [expiry, setExpiry] = useState("");
  const [visibility, setVisibility] = useState<RequirementVisibility>("PRIVATE");
  useEffect(() => {
    void Promise.all([
      privateApi<{ items: PublicCategoryDto[] }>("/categories"),
      privateApi<{ items: PublicLocationDto[] }>("/locations/search?q="),
    ])
      .then(([categoryPage, locationPage]) => {
        setCategories(categoryPage.items);
        setLocations(locationPage.items);
        setCategoryId(categoryPage.items[0]?.id ?? "");
        setLocationId(locationPage.items[0]?.id ?? "");
      })
      .catch((caught: unknown) =>
        unauthorized(caught, locale, `/account/requirements/new?lang=${locale}`, router),
      );
  }, []);
  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await privateApi<RequirementDto>("/requirements", {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({
          categoryId,
          locationId,
          includeDescendantLocations: descendants,
          budgetMinimumMinor: minimum,
          budgetMaximumMinor: maximum,
          currency: "BDT",
          pricePeriod: period,
          descriptionEn,
          descriptionBn,
          expiresAt: new Date(expiry).toISOString(),
          visibility,
        }),
      });
      router.push(`/account/requirements/${created.id}?lang=${locale}`);
    } catch {
      setError(
        locale === "bn"
          ? "তথ্য যাচাই করুন। বাজেট ও মেয়াদ বৈধ হতে হবে।"
          : "Check the form. Budget and expiry must be valid.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="private-card wide-card requirement-form-card">
      <span className="demo-label">{t.demo}</span>
      <h1>{t.new}</h1>
      <p className="privacy-notice">{t.privacy}</p>
      <form className="private-form two-column-form" onSubmit={(event) => void submit(event)}>
        <label>
          {t.category}
          <select
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            required
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label[locale]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.location}
          <select
            value={locationId}
            onChange={(event) => setLocationId(event.target.value)}
            required
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.path[locale]}
              </option>
            ))}
          </select>
        </label>
        <label className="choice full-field">
          <input
            type="checkbox"
            checked={descendants}
            onChange={(event) => setDescendants(event.target.checked)}
          />
          {t.descendants}
        </label>
        <label>
          {t.minimum}
          <input
            inputMode="numeric"
            pattern="[0-9]+"
            value={minimum}
            onChange={(event) => setMinimum(event.target.value)}
            required
          />
        </label>
        <label>
          {t.maximum}
          <input
            inputMode="numeric"
            pattern="[0-9]+"
            value={maximum}
            onChange={(event) => setMaximum(event.target.value)}
            required
          />
        </label>
        <label>
          {t.period}
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="FIXED">{locale === "bn" ? "নির্দিষ্ট" : "Fixed"}</option>
            <option value="DAY">{locale === "bn" ? "দৈনিক" : "Daily"}</option>
            <option value="MONTH">{locale === "bn" ? "মাসিক" : "Monthly"}</option>
          </select>
        </label>
        <label>
          {t.expiry}
          <input
            type="datetime-local"
            value={expiry}
            onChange={(event) => setExpiry(event.target.value)}
            required
          />
        </label>
        <label className="full-field">
          {t.descriptionEn}
          <textarea
            maxLength={2000}
            rows={4}
            value={descriptionEn}
            onChange={(event) => setDescriptionEn(event.target.value)}
          />
        </label>
        <label className="full-field">
          {t.descriptionBn}
          <textarea
            maxLength={2000}
            rows={4}
            value={descriptionBn}
            onChange={(event) => setDescriptionBn(event.target.value)}
          />
        </label>
        <fieldset className="choice-grid full-field">
          <legend>{t.visibility}</legend>
          <label className={visibility === "PRIVATE" ? "choice selected" : "choice"}>
            <input
              type="radio"
              checked={visibility === "PRIVATE"}
              onChange={() => setVisibility("PRIVATE")}
            />
            {t.private}
          </label>
          <label className={visibility === "MATCHING_SELLERS" ? "choice selected" : "choice"}>
            <input
              type="radio"
              checked={visibility === "MATCHING_SELLERS"}
              onChange={() => setVisibility("MATCHING_SELLERS")}
            />
            {t.matching}
          </label>
        </fieldset>
        {error ? (
          <p className="form-error full-field" role="alert">
            {error}
          </p>
        ) : null}
        <div className="sticky-actions full-field">
          <Link className="secondary-action" href={`/account/requirements?lang=${locale}`}>
            {locale === "bn" ? "ফিরে যান" : "Back"}
          </Link>
          <button className="primary-action" disabled={busy} type="submit">
            {t.create}
          </button>
        </div>
      </form>
    </section>
  );
}

export function RequirementDetailClient({
  locale,
  requirementId,
}: {
  locale: Locale;
  requirementId: string;
}) {
  const t = copy[locale];
  const router = useRouter();
  const [item, setItem] = useState<RequirementDto | null>(null);
  const [error, setError] = useState("");
  async function load() {
    try {
      setItem(
        await privateApi<RequirementDto>(`/requirements/${encodeURIComponent(requirementId)}`),
      );
    } catch (caught) {
      unauthorized(caught, locale, `/account/requirements/${requirementId}?lang=${locale}`, router);
    }
  }
  useEffect(() => {
    void load();
  }, [requirementId]);
  async function transition(action: "activate" | "pause" | "close") {
    if (!item) return;
    setError("");
    try {
      await privateApi(`/requirements/${item.id}/${action}`, {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ expectedVersion: item.version }),
      });
      await load();
    } catch {
      setError(
        locale === "bn"
          ? "অবস্থা পরিবর্তন করা যায়নি। আবার লোড করুন।"
          : "The state could not be changed. Reload and try again.",
      );
    }
  }
  async function remove() {
    if (!item) return;
    await privateApi(`/requirements/${item.id}`, { method: "DELETE" });
    router.push(`/account/requirements?lang=${locale}`);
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
      <span className="status-pill">{stateLabels[locale][item.state]}</span>
      <h1>{item.descriptionEn || item.descriptionBn}</h1>
      <dl className="requirement-summary">
        <div>
          <dt>{t.category}</dt>
          <dd>{item.categoryId}</dd>
        </div>
        <div>
          <dt>{t.location}</dt>
          <dd>{locale === "bn" ? item.locationLabelBn : item.locationLabelEn}</dd>
        </div>
        <div>
          <dt>{locale === "bn" ? "বাজেট" : "Budget"}</dt>
          <dd>
            BDT {item.budgetMinimumMinor}–{item.budgetMaximumMinor}
          </dd>
        </div>
        <div>
          <dt>{t.visibility}</dt>
          <dd>{item.visibility === "PRIVATE" ? t.private : t.matching}</dd>
        </div>
        <div>
          <dt>{t.expiry}</dt>
          <dd>{new Date(item.expiresAt).toLocaleString(locale === "bn" ? "bn-BD" : "en-BD")}</dd>
        </div>
        <div>
          <dt>{locale === "bn" ? "সংস্করণ" : "Version"}</dt>
          <dd>{item.version}</dd>
        </div>
      </dl>
      <div className="action-row">
        {item.permittedActions.includes("ACTIVATE") ? (
          <button
            className="primary-action"
            onClick={() => void transition("activate")}
            type="button"
          >
            {t.activate}
          </button>
        ) : null}
        {item.permittedActions.includes("PAUSE") ? (
          <button
            className="secondary-action"
            onClick={() => void transition("pause")}
            type="button"
          >
            {t.pause}
          </button>
        ) : null}
        {item.permittedActions.includes("CLOSE") ? (
          <button
            className="secondary-action"
            onClick={() => void transition("close")}
            type="button"
          >
            {t.close}
          </button>
        ) : null}
        {item.permittedActions.includes("DELETE") ? (
          <button className="text-action" onClick={() => void remove()} type="button">
            {locale === "bn" ? "খসড়া মুছুন" : "Delete draft"}
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

export function MatchingRequirementsClient({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const router = useRouter();
  const [page, setPage] = useState<MatchingRequirementPageDto | null>(null);
  useEffect(() => {
    void privateApi<MatchingRequirementPageDto>("/seller/matching-requirements")
      .then(setPage)
      .catch((error: unknown) =>
        unauthorized(error, locale, `/seller/requirements?lang=${locale}`, router),
      );
  }, []);
  return (
    <section className="private-card wide-card interaction-page">
      <span className="demo-label">{t.demo}</span>
      <h1>{t.matches}</h1>
      <p className="privacy-notice">{t.privacy}</p>
      {page === null ? (
        <p>{t.loading}</p>
      ) : page.items.length === 0 ? (
        <p>{t.noMatches}</p>
      ) : (
        <div className="requirement-list">
          {page.items.map((item) => (
            <article className="requirement-row" key={item.id}>
              <div>
                <h2>
                  {locale === "bn"
                    ? item.descriptionBn || item.descriptionEn
                    : item.descriptionEn || item.descriptionBn}
                </h2>
                <p>
                  {locale === "bn" ? item.locationLabelBn : item.locationLabelEn} · BDT{" "}
                  {item.budgetMinimumMinor}–{item.budgetMaximumMinor}
                </p>
                <small>
                  {new Date(item.expiresAt).toLocaleDateString(locale === "bn" ? "bn-BD" : "en-BD")}
                </small>
              </div>
              <span className="status-pill">
                {locale === "bn" ? item.categoryLabelBn : item.categoryLabelEn}
              </span>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
