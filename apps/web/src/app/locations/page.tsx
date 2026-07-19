import Link from "next/link";

import { DemonstrationLabel } from "@kroybikroy/ui";

import { PublicShell } from "../../components/public-shell";
import { getLocations } from "../../lib/api";
import { getLocale } from "../../lib/locale";
import { buildUrl } from "../../lib/urls";

export const dynamic = "force-dynamic";

type LocationSearchParameters = Promise<Record<string, string | string[] | undefined>>;

function safeReturnPath(value: string | string[] | undefined): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/";
}

export default async function LocationsPage({
  searchParams,
}: {
  searchParams: LocationSearchParameters;
}) {
  const parameters = await searchParams;
  const locale = getLocale(parameters.lang);
  const query = typeof parameters.q === "string" ? parameters.q : "";
  const returnTo = safeReturnPath(parameters.returnTo);
  const locations = await getLocations(query);

  return (
    <PublicShell locale={locale} path="/locations" query={parameters}>
      <main className="location-page">
        <section className="location-dialog" role="dialog" aria-labelledby="location-title">
          <div className="location-dialog-heading">
            <div>
              <p className="eyebrow">PUB-002</p>
              <h1 id="location-title">{locale === "bn" ? "লোকেশন বাছুন" : "Choose a location"}</h1>
            </div>
            <Link aria-label="Close location selector" href={buildUrl(returnTo, { lang: locale })}>
              ×
            </Link>
          </div>
          <p>
            {locale === "bn"
              ? "পরিচিত এলাকা, বাংলা নাম বা ইংরেজি বানান লিখুন।"
              : "Use a familiar area, Bangla name, or English spelling."}
          </p>
          <form className="location-search" action="/locations">
            <input name="lang" type="hidden" value={locale} />
            <input name="returnTo" type="hidden" value={returnTo} />
            <input
              aria-label="Search locations"
              autoFocus
              defaultValue={query}
              name="q"
              placeholder={locale === "bn" ? "যেমন: মিরপুর, উত্তরা" : "e.g. Mirpur, Airport Road"}
            />
            <button type="submit">{locale === "bn" ? "লোকেশন খুঁজুন" : "Find location"}</button>
          </form>
          <div className="location-results">
            <div className="location-results-title">
              <h2>
                {query
                  ? locale === "bn"
                    ? "মিলে যাওয়া লোকেশন"
                    : "Matching locations"
                  : locale === "bn"
                    ? "জনপ্রিয় এলাকা"
                    : "Popular areas"}
              </h2>
              <DemonstrationLabel locale={locale} />
            </div>
            {locations.length > 0 ? (
              locations.map((location) => (
                <Link
                  className="location-result"
                  key={location.id}
                  href={buildUrl(returnTo, {
                    lang: locale,
                    location: location.id,
                    locationLabel: location.label[locale],
                  })}
                >
                  <span className="location-result-icon" aria-hidden="true">
                    ⌖
                  </span>
                  <span>
                    <strong>{location.label[locale]}</strong>
                    <small>{location.path[locale]}</small>
                  </span>
                  <span aria-hidden="true">›</span>
                </Link>
              ))
            ) : (
              <div className="location-empty">
                {locale === "bn"
                  ? "কোনো লোকেশন পাওয়া যায়নি। অন্য বানান চেষ্টা করুন।"
                  : "No location found. Try another spelling."}
              </div>
            )}
          </div>
        </section>
      </main>
    </PublicShell>
  );
}
