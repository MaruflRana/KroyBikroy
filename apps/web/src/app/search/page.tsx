import Link from "next/link";

import { DemonstrationLabel } from "@kroybikroy/ui";

import { ListingCard } from "../../components/listing-card";
import { PublicShell } from "../../components/public-shell";
import { SearchBox } from "../../components/search-box";
import { getCategories, getSearch } from "../../lib/api";
import { copy, getLocale } from "../../lib/locale";
import { buildUrl } from "../../lib/urls";

export const dynamic = "force-dynamic";

type SearchPageParameters = Promise<Record<string, string | string[] | undefined>>;

export default async function SearchPage({ searchParams }: { searchParams: SearchPageParameters }) {
  const parameters = await searchParams;
  const locale = getLocale(parameters.lang);
  const q = typeof parameters.q === "string" ? parameters.q : "";
  const category = typeof parameters.category === "string" ? parameters.category : undefined;
  const location = typeof parameters.location === "string" ? parameters.location : undefined;
  const locationLabel =
    typeof parameters.locationLabel === "string" ? parameters.locationLabel : undefined;
  const sort = typeof parameters.sort === "string" ? parameters.sort : undefined;
  const [categories, results] = await Promise.all([
    getCategories(),
    getSearch({ q, category, location, sort }),
  ]);
  const t = copy[locale];
  const resultLabel = `${results.meta.total} ${results.meta.total === 1 ? "demonstration listing" : "demonstration listings"}`;

  return (
    <PublicShell
      locale={locale}
      path="/search"
      query={parameters}
      locationId={location}
      locationLabel={locationLabel}
    >
      <main className="search-page">
        <section className="search-strip">
          <div className="shell-width">
            <SearchBox
              compact
              initialQuery={q}
              locale={locale}
              locationId={location}
              locationLabel={locationLabel}
            />
          </div>
        </section>
        <div className="shell-width search-layout">
          <aside className="filter-panel">
            <div className="filter-title">
              <h2>{t.filters}</h2>
              <Link href={buildUrl("/search", { lang: locale })}>{t.clearFilters}</Link>
            </div>
            <form action="/search">
              <input name="lang" type="hidden" value={locale} />
              {q ? <input name="q" type="hidden" value={q} /> : null}
              <label>
                {t.category}
                <select defaultValue={category ?? ""} name="category">
                  <option value="">{t.all}</option>
                  {categories.map((item) => (
                    <option value={item.slug} key={item.id}>
                      {item.label[locale]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.location}
                <div className="selected-location">{locationLabel ?? t.all}</div>
              </label>
              {location ? <input name="location" type="hidden" value={location} /> : null}
              {locationLabel ? (
                <input name="locationLabel" type="hidden" value={locationLabel} />
              ) : null}
              <label>
                {locale === "bn" ? "সাজান" : "Sort"}
                <select defaultValue={sort ?? "newest"} name="sort">
                  <option value="newest">{locale === "bn" ? "সর্বশেষ" : "Newest"}</option>
                  <option value="price_asc">
                    {locale === "bn" ? "কম দাম আগে" : "Price: low to high"}
                  </option>
                  <option value="price_desc">
                    {locale === "bn" ? "বেশি দাম আগে" : "Price: high to low"}
                  </option>
                </select>
              </label>
              <button className="apply-button" type="submit">
                {locale === "bn" ? "প্রয়োগ করুন" : "Apply filters"}
              </button>
            </form>
          </aside>

          <section className="results-area">
            <div className="results-heading">
              <div>
                <p className="eyebrow">{t.results}</p>
                <h1>
                  {q.length > 0
                    ? q
                    : category
                      ? categories.find((item) => item.slug === category)?.label[locale]
                      : t.allCategories}
                </h1>
              </div>
              <p className="result-count">
                {resultLabel}
                <br />
                <span>Demonstration data</span>
              </p>
            </div>
            {results.items.length > 0 ? (
              <div className="listing-grid results-grid">
                {results.items.map((listing) => (
                  <ListingCard listing={listing} locale={locale} key={listing.id} />
                ))}
              </div>
            ) : (
              <div className="zero-state">
                <div className="zero-icon" aria-hidden="true">
                  ⌕
                </div>
                <DemonstrationLabel locale={locale} />
                <h2>{locale === "en" ? "No demonstration listings found" : t.noResults}</h2>
                <p>{t.noResultsBody}</p>
                <div className="zero-actions">
                  <Link className="primary-button" href={buildUrl("/search", { lang: locale })}>
                    {t.clearFilters}
                  </Link>
                  <Link
                    className="secondary-button"
                    href={buildUrl("/locations", { lang: locale, returnTo: "/search" })}
                  >
                    {t.chooseAnotherLocation}
                  </Link>
                </div>
                <Link className="requirement-link" href={buildUrl("/post", { lang: locale })}>
                  {locale === "bn"
                    ? "চাহিদা পোস্ট করার ফিচার পরে আসবে"
                    : "Post requirement is planned for a later slice"}
                </Link>
              </div>
            )}
          </section>
        </div>
      </main>
    </PublicShell>
  );
}
