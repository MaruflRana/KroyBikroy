"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { Locale, SearchResponseDto } from "@kroybikroy/contracts";

import { copy } from "../lib/locale";
import { buildUrl } from "../lib/urls";

interface SearchBoxProps {
  locale: Locale;
  initialQuery?: string;
  locationId?: string | undefined;
  locationLabel?: string | undefined;
  compact?: boolean;
}

export function SearchBox({
  locale,
  initialQuery = "",
  locationId,
  locationLabel,
  compact = false,
}: SearchBoxProps) {
  const [query, setQuery] = useState(initialQuery);
  const [suggestions, setSuggestions] = useState<SearchResponseDto["items"]>([]);
  const [hydrated, setHydrated] = useState(false);
  const t = copy[locale];

  useEffect(() => setHydrated(true), []);

  useEffect(() => {
    if (query.trim().length < 2 || query === initialQuery) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";
      const parameters = new URLSearchParams({ q: query });
      if (locationId) parameters.set("location", locationId);
      void fetch(`${baseUrl}/search?${parameters.toString()}`, { signal: controller.signal })
        .then((response) => (response.ok ? (response.json() as Promise<SearchResponseDto>) : null))
        .then((response) => setSuggestions(response?.items.slice(0, 5) ?? []))
        .catch(() => setSuggestions([]));
    }, 180);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [initialQuery, locationId, query]);

  return (
    <div className={`search-box-wrap${compact ? " compact" : ""}`}>
      <form className="search-box" action="/search" role="search">
        <span className="search-icon" aria-hidden="true">
          ⌕
        </span>
        <input
          aria-label="Search marketplace"
          data-hydrated={hydrated}
          name="q"
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t.searchPlaceholder}
          type="search"
          value={query}
        />
        <input name="lang" type="hidden" value={locale} />
        {locationId ? <input name="location" type="hidden" value={locationId} /> : null}
        {locationLabel ? <input name="locationLabel" type="hidden" value={locationLabel} /> : null}
        <button type="submit">{t.search}</button>
      </form>
      {suggestions.length > 0 ? (
        <div className="suggestion-panel" aria-label="Search suggestions">
          {suggestions.map((listing) => (
            <Link
              href={buildUrl(`/listing/${listing.slug}`, {
                lang: locale,
                location: locationId,
                locationLabel,
              })}
              key={listing.id}
            >
              <span>{listing.title[locale]}</span>
              <small>{listing.category.label[locale]} · Demonstration data</small>
            </Link>
          ))}
          <Link
            className="all-results-link"
            href={buildUrl("/search", {
              q: query,
              lang: locale,
              location: locationId,
              locationLabel,
            })}
          >
            {t.results} →
          </Link>
        </div>
      ) : null}
    </div>
  );
}
