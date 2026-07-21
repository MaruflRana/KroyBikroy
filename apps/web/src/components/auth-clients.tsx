"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type SyntheticEvent } from "react";

import type { Locale } from "@kroybikroy/contracts";

import { privateApi, PrivateApiError } from "../lib/private-api";
import { privateCopy } from "../lib/private-copy";
import { safeReturnTo, signInHref } from "../lib/return-to";

interface AccountSummary {
  id: string;
  displayName: string | null;
  preferredLocale: "EN" | "BN";
  accountPath: "INDIVIDUAL" | "INDIVIDUAL_SELLER" | "PROFESSIONAL" | null;
  onboardingComplete: boolean;
  selectedOrganizationId: string | null;
  testDataLabel: "Demonstration data";
}

function readableError(error: unknown, locale: Locale): string {
  if (error instanceof PrivateApiError && error.status === 429) {
    return locale === "bn"
      ? "অনেকবার চেষ্টা হয়েছে। পরে আবার চেষ্টা করুন।"
      : "Too many attempts. Please try again later.";
  }
  return locale === "bn"
    ? "অনুরোধটি সম্পন্ন করা যায়নি। তথ্য যাচাই করে আবার চেষ্টা করুন।"
    : "We could not complete that request. Check the details and try again.";
}

function AuthFrame({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  return (
    <section className="private-card auth-card" data-auth-hydrated={hydrated ? "true" : "false"}>
      <span className="demo-label">{privateCopy[locale].demo}</span>
      {children}
    </section>
  );
}

export function SignInClient({ locale, returnTo }: { locale: Locale; returnTo: string | null }) {
  const t = privateCopy[locale];
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await privateApi<{ challengeId: string }>("/auth/otp/challenges", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
      router.push(
        `/verify-phone?challenge=${encodeURIComponent(response.challengeId)}&lang=${locale}${
          returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ""
        }`,
      );
    } catch (caught) {
      setError(readableError(caught, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame locale={locale}>
      <h1>{t.signIn}</h1>
      <p>
        {locale === "bn"
          ? "আপনার নম্বর সার্ভারে নিরাপদভাবে যাচাই করা হবে।"
          : "Your number is normalized and verified securely by the server."}
      </p>
      <form className="private-form" onSubmit={(event) => void submit(event)}>
        <label>
          {t.phone}
          <input
            autoComplete="tel"
            inputMode="tel"
            name="phone"
            onChange={(event) => setPhone(event.target.value)}
            placeholder="01XXXXXXXXX"
            required
            value={phone}
          />
        </label>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="primary-action" disabled={busy} type="submit">
          {busy ? `${t.sendCode}…` : t.sendCode}
        </button>
      </form>
    </AuthFrame>
  );
}

export function VerifyPhoneClient({
  locale,
  challengeId,
  returnTo,
}: {
  locale: Locale;
  challengeId: string;
  returnTo: string | null;
}) {
  const t = privateCopy[locale];
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await privateApi<{ account: AccountSummary }>("/auth/otp/verifications", {
        method: "POST",
        body: JSON.stringify({ challengeId, code }),
      });
      router.replace(
        response.account.onboardingComplete
          ? (safeReturnTo(returnTo) ?? `/post?lang=${locale}`)
          : `/onboarding?lang=${locale}${
              returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ""
            }`,
      );
    } catch (caught) {
      setError(readableError(caught, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame locale={locale}>
      <h1>{t.verify}</h1>
      <p>
        {locale === "bn"
          ? "আপনার স্থানীয় গ্রহণযোগ্যতা কোড লিখুন।"
          : "Enter the local acceptance verification code."}
      </p>
      <form className="private-form" onSubmit={(event) => void submit(event)}>
        <label>
          {t.code}
          <input
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={10}
            onChange={(event) => setCode(event.target.value)}
            required
            value={code}
          />
        </label>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="primary-action" disabled={busy || !challengeId} type="submit">
          {t.continue}
        </button>
      </form>
    </AuthFrame>
  );
}

export function OnboardingClient({
  locale,
  returnTo,
}: {
  locale: Locale;
  returnTo: string | null;
}) {
  const t = privateCopy[locale];
  const router = useRouter();
  const [name, setName] = useState("");
  const [path, setPath] = useState<"INDIVIDUAL" | "INDIVIDUAL_SELLER" | "PROFESSIONAL">(
    "INDIVIDUAL_SELLER",
  );
  const [organization, setOrganization] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void privateApi<{ account: AccountSummary }>("/auth/me").catch((caught: unknown) => {
      if (caught instanceof PrivateApiError && caught.status === 401)
        router.replace(signInHref(locale, returnTo));
    });
  }, [locale, router]);

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await privateApi("/account", {
        method: "PATCH",
        body: JSON.stringify({
          displayName: name,
          preferredLocale: locale.toUpperCase(),
          accountPath: path,
        }),
      });
      if (path === "PROFESSIONAL") {
        await privateApi("/organizations", {
          method: "POST",
          body: JSON.stringify({ name: organization }),
        });
      }
      router.replace(
        safeReturnTo(returnTo) ??
          (path === "INDIVIDUAL" ? `/account?lang=${locale}` : `/post?lang=${locale}`),
      );
    } catch (caught) {
      setError(readableError(caught, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame locale={locale}>
      <h1>{t.onboarding}</h1>
      <form className="private-form" onSubmit={(event) => void submit(event)}>
        <label>
          {t.name}
          <input
            maxLength={80}
            minLength={2}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </label>
        <fieldset className="choice-grid">
          <legend>{locale === "bn" ? "অ্যাকাউন্টের ধরন" : "Account path"}</legend>
          {(
            [
              ["INDIVIDUAL", t.individual],
              ["INDIVIDUAL_SELLER", t.seller],
              ["PROFESSIONAL", t.professional],
            ] as const
          ).map(([value, label]) => (
            <label className={path === value ? "choice selected" : "choice"} key={value}>
              <input
                checked={path === value}
                name="accountPath"
                onChange={() => setPath(value)}
                type="radio"
              />
              {label}
            </label>
          ))}
        </fieldset>
        {path === "PROFESSIONAL" ? (
          <label>
            {t.organization}
            <input
              minLength={2}
              onChange={(event) => setOrganization(event.target.value)}
              required
              value={organization}
            />
          </label>
        ) : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="primary-action" disabled={busy} type="submit">
          {t.saveAccount}
        </button>
      </form>
    </AuthFrame>
  );
}

export function AccountClient({ locale }: { locale: Locale }) {
  const t = privateCopy[locale];
  const router = useRouter();
  const [account, setAccount] = useState<AccountSummary | null>(null);

  useEffect(() => {
    void privateApi<{ account: AccountSummary }>("/account")
      .then((response) => setAccount(response.account))
      .catch(() => router.replace(signInHref(locale, `/account?lang=${locale}`)));
  }, [locale, router]);

  async function signOut() {
    await privateApi<undefined>("/auth/logout", { method: "POST" });
    router.replace(`/?lang=${locale}`);
    router.refresh();
  }

  return (
    <section className="private-card">
      <span className="demo-label">{t.demo}</span>
      <h1>{t.account}</h1>
      {account ? (
        <>
          <dl className="account-summary">
            <div>
              <dt>{t.name}</dt>
              <dd>{account.displayName ?? "—"}</dd>
            </div>
            <div>
              <dt>{locale === "bn" ? "অ্যাকাউন্ট পথ" : "Account path"}</dt>
              <dd>
                {account.accountPath === "PROFESSIONAL"
                  ? t.professional
                  : account.accountPath === "INDIVIDUAL_SELLER"
                    ? t.seller
                    : t.individual}
              </dd>
            </div>
          </dl>
          <div className="action-row">
            <Link className="secondary-action" href={`/account/saved?lang=${locale}`}>
              {locale === "bn" ? "সংরক্ষিত" : "Saved"}
            </Link>
            <Link className="secondary-action" href={`/account/requests?lang=${locale}`}>
              {locale === "bn" ? "অনুরোধ" : "Requests"}
            </Link>
            <Link className="secondary-action" href={`/account/messages?lang=${locale}`}>
              {locale === "bn" ? "বার্তা" : "Messages"}
            </Link>
            <Link className="secondary-action" href={`/account/requirements?lang=${locale}`}>
              {locale === "bn" ? "চাহিদা" : "Requirements"}
            </Link>
            <Link className="secondary-action" href={`/account/notifications?lang=${locale}`}>
              {locale === "bn" ? "নোটিফিকেশন" : "Notifications"}
            </Link>
            <Link className="secondary-action" href={`/account/security?lang=${locale}`}>
              {t.security}
            </Link>
            {account.accountPath !== "INDIVIDUAL" ? (
              <Link className="secondary-action" href={`/seller?lang=${locale}`}>
                {t.sellerWorkspace}
              </Link>
            ) : null}
            <button className="text-action" onClick={() => void signOut()} type="button">
              {t.signOut}
            </button>
          </div>
        </>
      ) : (
        <p aria-live="polite">{locale === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>
      )}
    </section>
  );
}

export function SecurityClient({ locale }: { locale: Locale }) {
  const t = privateCopy[locale];
  const router = useRouter();
  const [sessions, setSessions] = useState<
    { id: string; createdAt: string; lastSeenAt: string; expiresAt: string }[]
  >([]);
  const [currentId, setCurrentId] = useState("");

  async function load() {
    try {
      const [me, response] = await Promise.all([
        privateApi<{ session: { id: string } }>("/auth/me"),
        privateApi<{ items: typeof sessions }>("/auth/sessions"),
      ]);
      setCurrentId(me.session.id);
      setSessions(response.items);
    } catch {
      router.replace(signInHref(locale, `/account/security?lang=${locale}`));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function revoke(id: string) {
    await privateApi<undefined>(`/auth/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (id === currentId) router.replace(signInHref(locale, `/account/security?lang=${locale}`));
    else await load();
  }

  return (
    <section className="private-card">
      <span className="demo-label">{t.demo}</span>
      <h1>{t.security}</h1>
      <div className="session-list">
        {sessions.map((session) => (
          <article key={session.id}>
            <div>
              <strong>
                {session.id === currentId
                  ? locale === "bn"
                    ? "বর্তমান সেশন"
                    : "Current session"
                  : locale === "bn"
                    ? "সক্রিয় সেশন"
                    : "Active session"}
              </strong>
              <p>
                {new Date(session.createdAt).toLocaleString(locale === "bn" ? "bn-BD" : "en-BD")}
              </p>
            </div>
            <button className="text-action" onClick={() => void revoke(session.id)} type="button">
              {locale === "bn" ? "বাতিল করুন" : "Revoke"}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
