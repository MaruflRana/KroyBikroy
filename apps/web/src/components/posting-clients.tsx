"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import type {
  ListingDraftDto,
  Locale,
  PostingConfigurationDto,
  SellerListingDto,
} from "@kroybikroy/contracts";
import { Money } from "@kroybikroy/ui";

import { idempotencyKey, privateApi, PrivateApiError } from "../lib/private-api";
import { privateCopy } from "../lib/private-copy";
import { listingStatusRoute } from "../lib/listing-status-route";
import { signInHref } from "../lib/return-to";

const intentLabels = {
  en: { BUY: "Sell", RENT: "Offer for rent", SERVICE: "Offer a service", JOB: "Post a job" },
  bn: { BUY: "বিক্রি", RENT: "ভাড়ার প্রস্তাব", SERVICE: "সেবা দিন", JOB: "চাকরি দিন" },
} as const;

const periodLabels = {
  en: {
    FIXED: "Fixed",
    HOUR: "Per hour",
    DAY: "Per day",
    WEEK: "Per week",
    MONTH: "Per month",
    YEAR: "Per year",
  },
  bn: {
    FIXED: "নির্দিষ্ট",
    HOUR: "প্রতি ঘণ্টা",
    DAY: "প্রতি দিন",
    WEEK: "প্রতি সপ্তাহ",
    MONTH: "প্রতি মাস",
    YEAR: "প্রতি বছর",
  },
} as const;

const statusLabels = {
  en: {
    DRAFT: "Draft",
    SUBMITTED: "Submitted for review",
    IN_REVIEW: "Under review",
    NEEDS_REVISION: "Revision requested",
    REJECTED: "Not approved for publication",
    PUBLISHED: "Published",
  },
  bn: {
    DRAFT: "ড্রাফট",
    SUBMITTED: "পর্যালোচনার জন্য জমা",
    IN_REVIEW: "পর্যালোচনাধীন",
    NEEDS_REVISION: "সংশোধন প্রয়োজন",
    REJECTED: "প্রকাশের জন্য অনুমোদিত নয়",
    PUBLISHED: "প্রকাশিত",
  },
} as const;

function loading(locale: Locale) {
  return <p aria-live="polite">{locale === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>;
}

function usePrivateRoute(locale: Locale) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return (error: unknown) => {
    if (error instanceof PrivateApiError && error.status === 401) {
      const query = searchParams.toString();
      router.replace(signInHref(locale, `${pathname}${query ? `?${query}` : ""}`));
      return true;
    }
    return false;
  };
}

export function DraftListClient({ locale, heading }: { locale: Locale; heading?: string }) {
  const t = privateCopy[locale];
  const handlePrivateError = usePrivateRoute(locale);
  const [drafts, setDrafts] = useState<SellerListingDto[] | null>(null);

  useEffect(() => {
    void privateApi<{ items: SellerListingDto[] }>("/seller/listings")
      .then((response) => setDrafts(response.items))
      .catch(handlePrivateError);
  }, []);

  return (
    <section className="private-card wide-card">
      <div className="section-heading-row">
        <div>
          <span className="demo-label">{t.demo}</span>
          <h1>{heading ?? t.drafts}</h1>
        </div>
        <Link className="primary-action compact-action" href={`/post/new?lang=${locale}`}>
          {t.newListing}
        </Link>
      </div>
      {drafts === null ? (
        loading(locale)
      ) : drafts.length === 0 ? (
        <p>{t.noDrafts}</p>
      ) : (
        <div className="draft-list">
          {drafts.map((draft) => (
            <article className="draft-row" key={draft.id}>
              <Image alt="" height={84} src={draft.imagePath} width={112} />
              <div>
                <span className={`status-pill ${draft.status.toLowerCase()}`}>
                  {statusLabels[locale][draft.status]}
                </span>
                <h2>{draft.title[locale] || draft.category.label[locale]}</h2>
                <p>
                  {draft.category.label[locale]} ·{" "}
                  {new Date(draft.updatedAt).toLocaleString(locale === "bn" ? "bn-BD" : "en-BD")}
                </p>
              </div>
              <Link
                className="secondary-action"
                href={
                  draft.status === "DRAFT" || draft.status === "NEEDS_REVISION"
                    ? `/post/${draft.id}?lang=${locale}`
                    : `/seller/listings/${draft.id}?lang=${locale}`
                }
              >
                {draft.status === "DRAFT" || draft.status === "NEEDS_REVISION" ? t.resume : t.view}
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function NewDraftClient({ locale }: { locale: Locale }) {
  const t = privateCopy[locale];
  const router = useRouter();
  const handlePrivateError = usePrivateRoute(locale);
  const [configuration, setConfiguration] = useState<PostingConfigurationDto | null>(null);
  const [intent, setIntent] = useState<"BUY" | "RENT" | "SERVICE" | "JOB" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const createCommand = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    void privateApi<PostingConfigurationDto>("/posting/configuration")
      .then(setConfiguration)
      .catch(handlePrivateError);
  }, []);

  async function chooseCategory(categoryId: string) {
    if (!intent) return;
    const signature = JSON.stringify({ intent, categoryId });
    if (createCommand.current?.signature !== signature) {
      createCommand.current = { signature, key: idempotencyKey() };
    }
    setBusy(true);
    setError("");
    try {
      const draft = await privateApi<ListingDraftDto>("/listing-drafts", {
        method: "POST",
        headers: { "idempotency-key": createCommand.current.key },
        body: JSON.stringify({ intent, categoryId }),
      });
      router.push(`/post/${draft.id}?lang=${locale}`);
    } catch (caught) {
      if (!handlePrivateError(caught)) {
        setError(
          locale === "bn"
            ? "ড্রাফট তৈরি করা যায়নি। আবার চেষ্টা করুন।"
            : "The draft could not be created. Try again.",
        );
      }
      setBusy(false);
    }
  }

  return (
    <section className="private-card wide-card post-step">
      <span className="demo-label">{t.demo}</span>
      <p className="step-kicker">{intent ? "POST-002" : "POST-001"}</p>
      <h1>{intent ? t.chooseCategory : t.chooseIntent}</h1>
      {!intent ? (
        <div className="choice-grid intent-grid">
          {(Object.keys(intentLabels.en) as (keyof typeof intentLabels.en)[]).map((value) => (
            <button
              className="choice large-choice"
              key={value}
              onClick={() => setIntent(value)}
              type="button"
            >
              <strong>{intentLabels[locale][value]}</strong>
            </button>
          ))}
        </div>
      ) : configuration ? (
        <>
          <button className="text-action" onClick={() => setIntent(null)} type="button">
            ← {t.back}
          </button>
          <div className="category-choice-grid">
            {configuration.categories
              .filter((category) => category.supportedModes.includes(intent))
              .map((category) => (
                <button
                  className="category-choice"
                  disabled={busy}
                  key={category.id}
                  onClick={() => void chooseCategory(category.id)}
                  type="button"
                >
                  <strong>{category.label[locale]}</strong>
                  <span>{intentLabels[locale][intent]}</span>
                </button>
              ))}
          </div>
        </>
      ) : (
        loading(locale)
      )}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

interface DraftForm {
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
  priceTaka: string;
  pricePeriod: "FIXED" | "HOUR" | "DAY" | "WEEK" | "MONTH" | "YEAR";
  publicLocationId: string;
  publicAttributes: Record<string, string | boolean>;
}

interface DraftRecovery {
  baseVersion: number;
  form: DraftForm;
}

function parseDraftRecovery(value: unknown): DraftRecovery | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const form = record.form;
  if (typeof form !== "object" || form === null || Array.isArray(form)) return null;
  const fields = form as Record<string, unknown>;
  const publicAttributes = fields.publicAttributes;
  if (
    !Number.isInteger(record.baseVersion) ||
    typeof fields.titleEn !== "string" ||
    typeof fields.titleBn !== "string" ||
    typeof fields.descriptionEn !== "string" ||
    typeof fields.descriptionBn !== "string" ||
    typeof fields.priceTaka !== "string" ||
    typeof fields.pricePeriod !== "string" ||
    !["FIXED", "HOUR", "DAY", "WEEK", "MONTH", "YEAR"].includes(fields.pricePeriod) ||
    typeof fields.publicLocationId !== "string" ||
    typeof publicAttributes !== "object" ||
    publicAttributes === null ||
    Array.isArray(publicAttributes) ||
    Object.values(publicAttributes).some(
      (field) => typeof field !== "string" && typeof field !== "boolean",
    )
  ) {
    return null;
  }
  return value as DraftRecovery;
}

function formFromDraft(draft: SellerListingDto): DraftForm {
  return {
    titleEn: draft.title.en,
    titleBn: draft.title.bn,
    descriptionEn: draft.description.en,
    descriptionBn: draft.description.bn,
    priceTaka: draft.price ? String(draft.price.amountMinor / 100) : "",
    pricePeriod: draft.price?.period ?? "FIXED",
    publicLocationId: draft.publicLocation?.id ?? "",
    publicAttributes: Object.fromEntries(
      draft.category.attributeSchema.fields.map((field) => [
        field.id,
        draft.publicAttributes[field.id] === undefined
          ? ""
          : String(draft.publicAttributes[field.id]),
      ]),
    ),
  };
}

function savePayload(form: DraftForm, draft: SellerListingDto) {
  const attributes: Record<string, string | number | boolean> = {};
  for (const field of draft.category.attributeSchema.fields) {
    const raw = form.publicAttributes[field.id];
    if (raw === "" || raw === undefined) continue;
    if (field.type === "number") attributes[field.id] = Number(raw);
    else if (field.type === "boolean") attributes[field.id] = raw === true || raw === "true";
    else attributes[field.id] = String(raw);
  }
  return {
    titleEn: form.titleEn,
    titleBn: form.titleBn,
    descriptionEn: form.descriptionEn,
    descriptionBn: form.descriptionBn,
    priceAmountMinor: form.priceTaka ? Math.round(Number(form.priceTaka) * 100) : null,
    pricePeriod: form.priceTaka ? form.pricePeriod : null,
    publicLocationId: form.publicLocationId || null,
    publicAttributes: attributes,
  };
}

export function DraftEditorClient({ locale, draftId }: { locale: Locale; draftId: string }) {
  const t = privateCopy[locale];
  const router = useRouter();
  const handlePrivateError = usePrivateRoute(locale);
  const [draft, setDraft] = useState<SellerListingDto | null>(null);
  const [configuration, setConfiguration] = useState<PostingConfigurationDto | null>(null);
  const [form, setForm] = useState<DraftForm | null>(null);
  const [step, setStep] = useState<"details" | "location">("details");
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error" | "conflict">("saved");
  const lastSaved = useRef("");
  const draftRef = useRef<SellerListingDto | null>(null);
  const formRef = useRef<DraftForm | null>(null);
  const queuedForm = useRef<DraftForm | null>(null);
  const pendingSave = useRef<Promise<SellerListingDto | null> | null>(null);
  const navigationInProgress = useRef(false);
  const recoveryBlocked = useRef(false);
  const recoveryStorageKey = `kroybikroy:draft-recovery:${draftId}`;

  function clearDraftRecovery(): void {
    try {
      window.sessionStorage.removeItem(recoveryStorageKey);
    } catch {
      // Session storage can be unavailable in hardened browser modes.
    }
  }

  function storeDraftRecovery(): void {
    if (recoveryBlocked.current) return;
    const currentDraft = draftRef.current;
    const currentForm = formRef.current;
    if (!currentDraft || !currentForm) return;
    try {
      window.sessionStorage.setItem(
        recoveryStorageKey,
        JSON.stringify({ baseVersion: currentDraft.version, form: currentForm }),
      );
    } catch {
      // The in-memory save still runs when session storage is unavailable.
    }
  }

  function readDraftRecovery(): DraftRecovery | null {
    try {
      const serialized = window.sessionStorage.getItem(recoveryStorageKey);
      return serialized ? parseDraftRecovery(JSON.parse(serialized) as unknown) : null;
    } catch {
      clearDraftRecovery();
      return null;
    }
  }

  function reconcileDraftRecoveryAfterSave(
    durableSerialization: string,
    previousVersion: number,
    durableDraft: SellerListingDto,
  ): void {
    const recovery = readDraftRecovery();
    if (!recovery) return;
    const recoverySerialization = JSON.stringify(savePayload(recovery.form, durableDraft));
    if (recoverySerialization === durableSerialization) {
      clearDraftRecovery();
      return;
    }
    if (recovery.baseVersion !== previousVersion) return;
    try {
      window.sessionStorage.setItem(
        recoveryStorageKey,
        JSON.stringify({ baseVersion: durableDraft.version, form: recovery.form }),
      );
    } catch {
      // The existing recovery snapshot remains conservative when storage cannot be updated.
    }
  }

  async function load({ discardRecovery = false }: { discardRecovery?: boolean } = {}) {
    try {
      const [loadedDraft, loadedConfiguration] = await Promise.all([
        privateApi<SellerListingDto>(`/seller/listings/${encodeURIComponent(draftId)}`),
        privateApi<PostingConfigurationDto>("/posting/configuration"),
      ]);
      if (loadedDraft.status !== "DRAFT" && loadedDraft.status !== "NEEDS_REVISION") {
        if (discardRecovery) clearDraftRecovery();
        router.replace(listingStatusRoute(draftId, locale, loadedDraft.status));
        return;
      }
      const serverForm = formFromDraft(loadedDraft);
      const serverSerialization = JSON.stringify(savePayload(serverForm, loadedDraft));
      const recovery = discardRecovery ? null : readDraftRecovery();
      let loadedForm = serverForm;
      let recoveryConflict = false;
      if (recovery) {
        const recoverySerialization = JSON.stringify(savePayload(recovery.form, loadedDraft));
        if (recoverySerialization === serverSerialization) clearDraftRecovery();
        else {
          loadedForm = recovery.form;
          recoveryConflict = recovery.baseVersion !== loadedDraft.version;
        }
      }
      recoveryBlocked.current = recoveryConflict;
      lastSaved.current = serverSerialization;
      draftRef.current = loadedDraft;
      formRef.current = loadedForm;
      setDraft(loadedDraft);
      setConfiguration(loadedConfiguration);
      setForm(loadedForm);
      setSaveState(recoveryConflict ? "conflict" : loadedForm === serverForm ? "saved" : "saving");
      if (discardRecovery) clearDraftRecovery();
    } catch (caught) {
      handlePrivateError(caught);
    }
  }

  useEffect(() => {
    void load();
  }, [draftId]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  async function persist(currentForm: DraftForm): Promise<SellerListingDto | null> {
    if (recoveryBlocked.current) {
      setSaveState("conflict");
      return null;
    }
    queuedForm.current = currentForm;
    if (pendingSave.current) return pendingSave.current;
    const operation = (async () => {
      let latestSaved = draftRef.current;
      while (queuedForm.current) {
        const nextForm = queuedForm.current;
        queuedForm.current = null;
        const currentDraft = draftRef.current;
        if (!currentDraft) return null;
        const payload = savePayload(nextForm, currentDraft);
        const serialized = JSON.stringify(payload);
        if (serialized === lastSaved.current) continue;
        setSaveState("saving");
        try {
          const saved = await privateApi<SellerListingDto>(
            currentDraft.status === "NEEDS_REVISION"
              ? `/seller/listings/${encodeURIComponent(currentDraft.id)}/revision`
              : `/listing-drafts/${encodeURIComponent(currentDraft.id)}`,
            {
              method: "PATCH",
              body: JSON.stringify({ expectedVersion: currentDraft.version, ...payload }),
            },
          );
          lastSaved.current = serialized;
          draftRef.current = saved;
          reconcileDraftRecoveryAfterSave(serialized, currentDraft.version, saved);
          setDraft(saved);
          latestSaved = saved;
        } catch (caught) {
          queuedForm.current = null;
          if (caught instanceof PrivateApiError && caught.status === 409) setSaveState("conflict");
          else if (!handlePrivateError(caught)) setSaveState("error");
          return null;
        }
      }
      setSaveState("saved");
      return latestSaved;
    })().finally(() => {
      pendingSave.current = null;
    });
    pendingSave.current = operation;
    return operation;
  }

  async function flushBeforeNavigation(navigate?: () => void): Promise<boolean> {
    if (recoveryBlocked.current) {
      setSaveState("conflict");
      return false;
    }
    if (navigationInProgress.current) return false;
    navigationInProgress.current = true;
    try {
      let newestSerialization = "";
      do {
        const latestForm = formRef.current;
        const latestDraft = draftRef.current;
        if (!latestForm || !latestDraft) return false;
        const saved = await persist(latestForm);
        if (!saved) return false;
        const newestForm = formRef.current;
        const newestDraft = draftRef.current;
        if (!newestForm || !newestDraft) return false;
        newestSerialization = JSON.stringify(savePayload(newestForm, newestDraft));
      } while (newestSerialization !== lastSaved.current);
      navigate?.();
      return true;
    } finally {
      navigationInProgress.current = false;
    }
  }

  useEffect(() => {
    if (!form || !draft || recoveryBlocked.current) return;
    const serialized = JSON.stringify(savePayload(form, draft));
    if (serialized === lastSaved.current) return;
    setSaveState("saving");
    const timer = setTimeout(() => void persist(form), 700);
    return () => clearTimeout(timer);
  }, [form, draft?.version]);

  useEffect(() => {
    if (!form || !draft || JSON.stringify(savePayload(form, draft)) === lastSaved.current) return;
    const protectUnsavedWork = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", protectUnsavedWork);
    return () => window.removeEventListener("beforeunload", protectUnsavedWork);
  }, [form, draft]);

  useEffect(() => {
    if (!form || !draft) return;
    const flushBeforeClientNavigation = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      ) {
        return;
      }
      const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (navigationInProgress.current) {
        event.preventDefault();
        return;
      }
      const latestForm = formRef.current;
      const latestDraft = draftRef.current;
      if (!latestForm || !latestDraft) return;
      const serialized = JSON.stringify(savePayload(latestForm, latestDraft));
      if (serialized === lastSaved.current) return;
      event.preventDefault();
      void flushBeforeNavigation(() =>
        router.push(`${destination.pathname}${destination.search}${destination.hash}`),
      );
    };
    document.addEventListener("click", flushBeforeClientNavigation, true);
    return () => document.removeEventListener("click", flushBeforeClientNavigation, true);
  }, [draft, form, router]);

  useEffect(() => {
    if (!draft) return;
    const navigationApi = (
      window as unknown as {
        navigation?: {
          addEventListener(type: "navigate", listener: (event: Event) => void): void;
          removeEventListener(type: "navigate", listener: (event: Event) => void): void;
        };
      }
    ).navigation;
    const supportsPrecommit =
      typeof (window as unknown as { NavigationPrecommitController?: unknown })
        .NavigationPrecommitController === "function";
    const editorUrl = window.location.href;
    const flushBeforeHistoryTraversal = (event: Event) => {
      const navigationEvent = event as Event & {
        canIntercept?: boolean;
        intercept?(options: {
          handler?: () => Promise<void>;
          precommitHandler?: () => Promise<void>;
        }): void;
        navigationType?: string;
      };
      if (
        navigationEvent.navigationType !== "traverse" ||
        !navigationEvent.canIntercept ||
        !navigationEvent.intercept
      ) {
        return;
      }
      if (supportsPrecommit) {
        navigationEvent.intercept({
          precommitHandler: async () => {
            if (!(await flushBeforeNavigation())) {
              throw new DOMException("Draft save failed before history traversal.", "AbortError");
            }
          },
        });
        return;
      }
      storeDraftRecovery();
      navigationEvent.intercept({
        handler: async () => {
          if (await flushBeforeNavigation()) {
            clearDraftRecovery();
            return;
          }
          const latestForm = formRef.current;
          if (latestForm && (await persist(latestForm))) clearDraftRecovery();
          window.location.replace(editorUrl);
        },
      });
    };
    if (!navigationApi) {
      const preserveBeforeLegacyTraversal = () => {
        storeDraftRecovery();
        void flushBeforeNavigation();
      };
      window.addEventListener("popstate", preserveBeforeLegacyTraversal);
      return () => window.removeEventListener("popstate", preserveBeforeLegacyTraversal);
    }
    navigationApi.addEventListener("navigate", flushBeforeHistoryTraversal);
    return () => navigationApi.removeEventListener("navigate", flushBeforeHistoryTraversal);
  }, [draft?.id]);

  function updateAttribute(fieldId: string, value: string | boolean) {
    setForm((current) =>
      current
        ? { ...current, publicAttributes: { ...current.publicAttributes, [fieldId]: value } }
        : current,
    );
  }

  async function preview() {
    if (!form || !draft) return;
    await flushBeforeNavigation(() => router.push(`/post/${draftId}/preview?lang=${locale}`));
  }

  async function leaveAndResumeLater() {
    if (!form || !draft) return;
    await flushBeforeNavigation(() => router.push(`/post?lang=${locale}`));
  }

  if (!draft || !form || !configuration) return loading(locale);
  const saveMessage =
    saveState === "saving"
      ? t.saveStateSaving
      : saveState === "error"
        ? t.saveStateError
        : saveState === "conflict"
          ? t.conflict
          : t.saveStateSaved;

  return (
    <section className="private-card wide-card post-step editor-card">
      <div className="editor-heading">
        <div>
          <span className="demo-label">{t.demo}</span>
          <p className="step-kicker">{step === "details" ? "POST-003" : "POST-004"}</p>
          <h1>{step === "details" ? t.details : t.location}</h1>
        </div>
        <p className={`save-state ${saveState}`} aria-live="polite">
          {saveMessage}
        </p>
      </div>
      {saveState === "conflict" ? (
        <button
          className="secondary-action"
          onClick={() => {
            void load({ discardRecovery: true });
          }}
          type="button"
        >
          {t.reload}
        </button>
      ) : null}
      {step === "details" ? (
        <div className="private-form two-column-form">
          <label>
            Title (English)
            <input
              maxLength={120}
              onChange={(event) => setForm({ ...form, titleEn: event.target.value })}
              value={form.titleEn}
            />
          </label>
          <label>
            শিরোনাম (বাংলা)
            <input
              lang="bn"
              maxLength={120}
              onChange={(event) => setForm({ ...form, titleBn: event.target.value })}
              value={form.titleBn}
            />
          </label>
          <label className="full-field">
            Description (English)
            <textarea
              maxLength={5000}
              onChange={(event) => setForm({ ...form, descriptionEn: event.target.value })}
              rows={5}
              value={form.descriptionEn}
            />
          </label>
          <label className="full-field">
            বিবরণ (বাংলা)
            <textarea
              lang="bn"
              maxLength={5000}
              onChange={(event) => setForm({ ...form, descriptionBn: event.target.value })}
              rows={5}
              value={form.descriptionBn}
            />
          </label>
          <label>
            {locale === "bn" ? "মূল্য (টাকা)" : "Price (BDT)"}
            <input
              min="0"
              onChange={(event) => setForm({ ...form, priceTaka: event.target.value })}
              step="0.01"
              type="number"
              value={form.priceTaka}
            />
          </label>
          <label>
            {locale === "bn" ? "মূল্যের সময়কাল" : "Price period"}
            <select
              onChange={(event) =>
                setForm({ ...form, pricePeriod: event.target.value as DraftForm["pricePeriod"] })
              }
              value={form.pricePeriod}
            >
              {Object.entries(periodLabels[locale]).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="full-field dynamic-fields">
            <h2>{draft.category.label[locale]}</h2>
            {draft.category.attributeSchema.fields.map((field) => (
              <label key={field.id}>
                {field.label[locale]}
                {field.required ? " *" : ""}
                {field.allowedValues ? (
                  <select
                    onChange={(event) => updateAttribute(field.id, event.target.value)}
                    value={String(form.publicAttributes[field.id] ?? "")}
                  >
                    <option value="">—</option>
                    {field.allowedValues.map((value) => (
                      <option key={value} value={value}>
                        {field.allowedValueLabels?.[value]?.[locale] ?? value}
                      </option>
                    ))}
                  </select>
                ) : field.type === "boolean" ? (
                  <select
                    onChange={(event) => updateAttribute(field.id, event.target.value)}
                    value={String(form.publicAttributes[field.id] ?? "")}
                  >
                    <option value="">—</option>
                    <option value="true">{locale === "bn" ? "হ্যাঁ" : "Yes"}</option>
                    <option value="false">{locale === "bn" ? "না" : "No"}</option>
                  </select>
                ) : (
                  <input
                    min={field.minimum}
                    max={field.maximum}
                    minLength={field.minLength}
                    maxLength={field.maxLength}
                    onChange={(event) => updateAttribute(field.id, event.target.value)}
                    type={field.type === "number" ? "number" : "text"}
                    value={String(form.publicAttributes[field.id] ?? "")}
                  />
                )}
              </label>
            ))}
          </div>
          <div className="slice-notice full-field">
            <strong>{t.mediaNotice}</strong>
            <p>
              {locale === "bn"
                ? "প্রিভিউতে বিদ্যমান ক্যাটাগরি ডেমোনস্ট্রেশন ছবি ব্যবহার করা হবে।"
                : "The existing category demonstration illustration will be used in preview."}
            </p>
          </div>
        </div>
      ) : (
        <div className="private-form">
          <label>
            {locale === "bn" ? "পাবলিক এলাকা" : "Canonical public location"}
            <select
              onChange={(event) => setForm({ ...form, publicLocationId: event.target.value })}
              value={form.publicLocationId}
            >
              <option value="">{locale === "bn" ? "এলাকা বাছুন" : "Choose an area"}</option>
              {configuration.locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.label[locale]}
                </option>
              ))}
            </select>
          </label>
          <div className="privacy-notice">
            <strong>{locale === "bn" ? "পাবলিক তথ্য" : "Public information"}</strong>
            <p>{t.publicLocationNotice}</p>
          </div>
        </div>
      )}
      <div className="sticky-actions">
        {step === "location" ? (
          <button className="secondary-action" onClick={() => setStep("details")} type="button">
            {t.back}
          </button>
        ) : (
          <button className="text-action" onClick={() => void leaveAndResumeLater()} type="button">
            {locale === "bn" ? "পরে চালিয়ে যাব" : "Leave and resume later"}
          </button>
        )}
        <button
          className="primary-action"
          disabled={saveState === "saving" || saveState === "conflict"}
          onClick={() => (step === "details" ? setStep("location") : void preview())}
          type="button"
        >
          {step === "details" ? t.next : t.preview}
        </button>
      </div>
    </section>
  );
}

export function DraftPreviewClient({
  locale,
  draftId,
  sellerView = false,
}: {
  locale: Locale;
  draftId: string;
  sellerView?: boolean;
}) {
  const t = privateCopy[locale];
  const router = useRouter();
  const handlePrivateError = usePrivateRoute(locale);
  const [draft, setDraft] = useState<SellerListingDto | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitCommand = useRef<{ version: number; key: string } | null>(null);

  useEffect(() => {
    void privateApi<SellerListingDto>(`/seller/listings/${encodeURIComponent(draftId)}`)
      .then(setDraft)
      .catch(handlePrivateError);
  }, [draftId]);

  async function submit() {
    if (!draft) return;
    if (submitCommand.current?.version !== draft.version) {
      submitCommand.current = { version: draft.version, key: idempotencyKey() };
    }
    setBusy(true);
    setError("");
    try {
      const endpoint = draft.status === "NEEDS_REVISION" ? "resubmit" : "submit";
      await privateApi<ListingDraftDto | SellerListingDto>(
        `/listing-drafts/${encodeURIComponent(draft.id)}/${endpoint}`,
        {
          method: "POST",
          headers: { "idempotency-key": submitCommand.current.key },
          body: JSON.stringify({ expectedVersion: draft.version }),
        },
      );
      router.replace(`/post/${draft.id}/submitted?lang=${locale}`);
    } catch (caught) {
      if (!handlePrivateError(caught))
        setError(
          locale === "bn"
            ? "জমা দেওয়ার আগে প্রয়োজনীয় সব তথ্য পূরণ করুন।"
            : "Complete every required field before submitting.",
        );
      setBusy(false);
    }
  }

  if (!draft) return loading(locale);
  return (
    <section className="private-card wide-card preview-card">
      <div className="section-heading-row">
        <div>
          <span className="demo-label">{t.demo}</span>
          <p className="step-kicker">POST-007</p>
          <h1>{t.preview}</h1>
        </div>
        <span className={`status-pill ${draft.status.toLowerCase()}`}>
          {statusLabels[locale][draft.status]}
        </span>
      </div>
      <p className="preview-disclosure">
        {locale === "bn"
          ? "এটি সংরক্ষিত তথ্যের ঠিক পাবলিক উপস্থাপনা। জমা দেওয়ার পরও পর্যালোচনা না হওয়া পর্যন্ত এটি ব্যক্তিগত থাকবে।"
          : "This is the exact public representation of the saved data. After submission it remains private until a future review approves it."}
      </p>
      <article className="listing-preview">
        <Image alt="" height={360} priority src={draft.imagePath} width={540} />
        <div>
          <p>{draft.category.label[locale]}</p>
          <h2>{draft.title[locale] || draft.title.en || draft.title.bn}</h2>
          {draft.price ? (
            <Money
              amountMinor={draft.price.amountMinor}
              locale={locale}
              period={draft.price.period}
            />
          ) : (
            <p>—</p>
          )}
          <p>{draft.publicLocation?.label[locale] ?? "—"}</p>
          <p>{draft.description[locale] || draft.description.en || draft.description.bn}</p>
          <dl className="attribute-preview">
            {Object.entries(draft.publicAttributes).map(([key, value]) => {
              const field = draft.category.attributeSchema.fields.find(
                (candidate) => candidate.id === key,
              );
              return (
                <div key={key}>
                  <dt>{field?.label[locale] ?? key}</dt>
                  <dd>
                    {typeof value === "boolean"
                      ? value
                        ? locale === "bn"
                          ? "হ্যাঁ"
                          : "Yes"
                        : locale === "bn"
                          ? "না"
                          : "No"
                      : typeof value === "string"
                        ? (field?.allowedValueLabels?.[value]?.[locale] ?? value)
                        : value}
                  </dd>
                </div>
              );
            })}
          </dl>
          <div className="slice-notice">
            <strong>{t.mediaNotice}</strong>
          </div>
        </div>
      </article>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="sticky-actions">
        {(draft.status === "DRAFT" || draft.status === "NEEDS_REVISION") && !sellerView ? (
          <>
            <Link className="secondary-action" href={`/post/${draft.id}?lang=${locale}`}>
              {t.back}
            </Link>
            <button
              className="primary-action"
              disabled={busy}
              onClick={() => void submit()}
              type="button"
            >
              {draft.status === "NEEDS_REVISION"
                ? locale === "bn"
                  ? "সংশোধিত লিস্টিং পুনরায় জমা দিন"
                  : "Resubmit revised listing"
                : t.submit}
            </button>
          </>
        ) : (
          <Link className="primary-action" href={`/seller/listings?lang=${locale}`}>
            {t.myListings}
          </Link>
        )}
      </div>
    </section>
  );
}

export function SubmittedClient({ locale, draftId }: { locale: Locale; draftId: string }) {
  const t = privateCopy[locale];
  const router = useRouter();
  const handlePrivateError = usePrivateRoute(locale);
  const [draft, setDraft] = useState<SellerListingDto | null>(null);
  useEffect(() => {
    void privateApi<SellerListingDto>(`/seller/listings/${encodeURIComponent(draftId)}`)
      .then((loaded) => {
        if (loaded.status !== "SUBMITTED") {
          router.replace(listingStatusRoute(draftId, locale, loaded.status));
          return;
        }
        setDraft(loaded);
      })
      .catch(handlePrivateError);
  }, [draftId]);
  if (!draft) return loading(locale);
  return (
    <section className="private-card outcome-card">
      <span className="demo-label">{t.demo}</span>
      <p className="step-kicker">POST-008</p>
      <div className="outcome-mark" aria-hidden="true">
        ✓
      </div>
      <h1>{t.submitted}</h1>
      <p>{t.submittedBody}</p>
      <p>
        <strong>{draft.title[locale] || draft.title.en || draft.category.label[locale]}</strong> ·{" "}
        {statusLabels[locale][draft.status]}
      </p>
      <div className="action-row">
        <Link className="primary-action" href={`/seller/listings?lang=${locale}`}>
          {t.myListings}
        </Link>
        <Link className="secondary-action" href={`/post/new?lang=${locale}`}>
          {t.newListing}
        </Link>
      </div>
    </section>
  );
}

export function SellerOverviewClient({ locale }: { locale: Locale }) {
  const t = privateCopy[locale];
  const [items, setItems] = useState<SellerListingDto[]>([]);
  const handlePrivateError = usePrivateRoute(locale);
  useEffect(() => {
    void privateApi<{ items: SellerListingDto[] }>("/seller/listings")
      .then((response) => setItems(response.items))
      .catch(handlePrivateError);
  }, []);
  const counts = useMemo(
    () => ({
      drafts: items.filter((item) => item.status === "DRAFT").length,
      submitted: items.filter((item) => item.status === "SUBMITTED").length,
    }),
    [items],
  );
  return (
    <section className="private-card wide-card">
      <span className="demo-label">{t.demo}</span>
      <h1>{t.sellerWorkspace}</h1>
      <div className="seller-stats">
        <article>
          <strong>{counts.drafts}</strong>
          <span>{statusLabels[locale].DRAFT}</span>
        </article>
        <article>
          <strong>{counts.submitted}</strong>
          <span>{statusLabels[locale].SUBMITTED}</span>
        </article>
      </div>
      <div className="action-row">
        <Link className="primary-action" href={`/post/new?lang=${locale}`}>
          {t.newListing}
        </Link>
        <Link className="secondary-action" href={`/seller/listings?lang=${locale}`}>
          {t.myListings}
        </Link>
        <Link className="secondary-action" href={`/seller/leads?lang=${locale}`}>
          {locale === "bn" ? "লিড" : "Leads"}
        </Link>
        <Link className="secondary-action" href={`/seller/requirements?lang=${locale}`}>
          {locale === "bn" ? "মিল থাকা চাহিদা" : "Matching requirements"}
        </Link>
      </div>
    </section>
  );
}
