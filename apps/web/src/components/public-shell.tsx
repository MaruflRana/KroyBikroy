import Link from "next/link";
import type { ReactNode } from "react";

import type { Locale } from "@kroybikroy/contracts";

import { copy } from "../lib/locale";
import { buildUrl, type QueryValue } from "../lib/urls";

interface PublicShellProps {
  children: ReactNode;
  locale: Locale;
  path: string;
  query?: Record<string, QueryValue | string[]>;
  locationId?: string | undefined;
  locationLabel?: string | undefined;
}

const icons = {
  home: "⌂",
  search: "⌕",
  post: "+",
  messages: "✉",
  account: "○",
} as const;

export function PublicShell({
  children,
  locale,
  path,
  query = {},
  locationId,
  locationLabel,
}: PublicShellProps) {
  const t = copy[locale];
  const common = { lang: locale, location: locationId, locationLabel };
  const scalarQuery = Object.fromEntries(
    Object.entries(query).flatMap(([key, value]) =>
      Array.isArray(value) ? (value[0] === undefined ? [] : [[key, value[0]]]) : [[key, value]],
    ),
  ) as Record<string, QueryValue>;
  const languageHref = buildUrl(path, {
    ...scalarQuery,
    ...common,
    lang: locale === "en" ? "bn" : "en",
  });
  const locationHref = buildUrl("/locations", {
    lang: locale,
    returnTo: path,
    location: locationId,
    locationLabel,
  });

  return (
    <div className="site-frame">
      <header className="site-header">
        <div className="utility-bar shell-width">
          <Link className="location-control" href={locationHref}>
            <span aria-hidden="true">⌖</span> {locationLabel ?? t.chooseLocation}
          </Link>
          <div className="utility-links">
            <Link href={languageHref} hrefLang={locale === "en" ? "bn" : "en"}>
              {locale === "en" ? "বাংলা" : "English"}
            </Link>
            <Link href={buildUrl("/account/messages", common)}>{t.messages}</Link>
            <Link href={buildUrl("/account", common)}>{t.account}</Link>
          </div>
        </div>
        <div className="main-header shell-width">
          <Link className="wordmark" href={buildUrl("/", common)} aria-label="KroyBikroy home">
            <span>Kroy</span>Bikroy
          </Link>
          <nav className="primary-nav" aria-label="Primary">
            <Link href={buildUrl("/search", { ...common, category: "property-sale" })}>
              {t.buy}
            </Link>
            <Link href={buildUrl("/search", { ...common, category: "property-rent" })}>
              {t.rent}
            </Link>
            <Link href={buildUrl("/search", { ...common, q: "property" })}>{t.property}</Link>
            <Link href={buildUrl("/search", { ...common, category: "service" })}>{t.services}</Link>
            <Link href={buildUrl("/#categories", common)}>{t.allCategories}</Link>
          </nav>
          <Link className="post-button" href={buildUrl("/post", common)}>
            <span aria-hidden="true">＋</span> {t.postListing}
          </Link>
        </div>
      </header>
      {children}
      <footer className="site-footer">
        <div className="shell-width footer-inner">
          <p>
            <strong>KroyBikroy</strong> · Public marketplace foundation
          </p>
          <p>Demonstration data · Verification features are not yet active</p>
        </div>
      </footer>
      <nav className="mobile-nav" aria-label="Mobile">
        <Link href={buildUrl("/", common)}>
          <span aria-hidden="true">{icons.home}</span>
          {t.home}
        </Link>
        <Link href={buildUrl("/search", common)}>
          <span aria-hidden="true">{icons.search}</span>
          {t.search}
        </Link>
        <Link className="mobile-post" href={buildUrl("/post", common)}>
          <span aria-hidden="true">{icons.post}</span>
          {t.post}
        </Link>
        <Link href={buildUrl("/account/messages", common)}>
          <span aria-hidden="true">{icons.messages}</span>
          {t.messages}
        </Link>
        <Link href={buildUrl("/account", common)}>
          <span aria-hidden="true">{icons.account}</span>
          {t.account}
        </Link>
      </nav>
    </div>
  );
}
