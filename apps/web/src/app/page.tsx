import Link from "next/link";

import { DemonstrationLabel } from "@kroybikroy/ui";

import { CategoryCard } from "../components/category-card";
import { ListingCard } from "../components/listing-card";
import { PublicShell } from "../components/public-shell";
import { SearchBox } from "../components/search-box";
import { getCategories, getSearch } from "../lib/api";
import { copy, getLocale } from "../lib/locale";
import { buildUrl } from "../lib/urls";

export const dynamic = "force-dynamic";

type HomeSearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function HomePage({ searchParams }: { searchParams: HomeSearchParams }) {
  const parameters = await searchParams;
  const locale = getLocale(parameters.lang);
  const locationId = typeof parameters.location === "string" ? parameters.location : undefined;
  const locationLabel =
    typeof parameters.locationLabel === "string" ? parameters.locationLabel : undefined;
  const [categories, featured] = await Promise.all([
    getCategories(),
    getSearch(locationId ? { location: locationId } : {}),
  ]);
  const t = copy[locale];

  return (
    <PublicShell
      locale={locale}
      path="/"
      query={parameters}
      locationId={locationId}
      locationLabel={locationLabel}
    >
      <main>
        <section className="hero">
          <div className="hero-glow" aria-hidden="true" />
          <div className="shell-width hero-inner">
            <div className="hero-copy">
              <DemonstrationLabel locale={locale} />
              <h1>{t.heading}</h1>
              <p>{t.subheading}</p>
            </div>
            <SearchBox locale={locale} locationId={locationId} locationLabel={locationLabel} />
            <div className="quick-links">
              <span>{locale === "bn" ? "জনপ্রিয়:" : "Popular:"}</span>
              <Link
                href={buildUrl("/search", {
                  lang: locale,
                  q: locale === "bn" ? "বাসা" : "flat",
                  location: locationId,
                  locationLabel,
                })}
              >
                {locale === "bn" ? "বাসা" : "Flats"}
              </Link>
              <Link
                href={buildUrl("/search", {
                  lang: locale,
                  q: locale === "bn" ? "মোবাইল" : "mobile",
                  location: locationId,
                  locationLabel,
                })}
              >
                {locale === "bn" ? "মোবাইল" : "Mobiles"}
              </Link>
              <Link
                href={buildUrl("/search", {
                  lang: locale,
                  q: locale === "bn" ? "চাকরি" : "job",
                  location: locationId,
                  locationLabel,
                })}
              >
                {locale === "bn" ? "চাকরি" : "Jobs"}
              </Link>
            </div>
          </div>
        </section>

        <section className="section shell-width" id="categories">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{locale === "bn" ? "অন্বেষণ" : "Explore"}</p>
              <h2>{t.browse}</h2>
            </div>
            <p className="metric-note">
              {categories.length} {locale === "bn" ? "টি সক্রিয় ক্যাটাগরি" : "active categories"} ·{" "}
              <span>Demonstration data</span>
            </p>
          </div>
          <div className="category-grid">
            {categories.map((category) => (
              <CategoryCard category={category} locale={locale} key={category.id} />
            ))}
          </div>
        </section>

        <section className="section soft-section">
          <div className="shell-width">
            <div className="section-heading">
              <div>
                <p className="eyebrow">{locale === "bn" ? "নতুন" : "Fresh"}</p>
                <h2>{t.latest}</h2>
              </div>
              <Link
                className="text-link"
                href={buildUrl("/search", { lang: locale, location: locationId, locationLabel })}
              >
                {t.allCategories} →
              </Link>
            </div>
            <div className="listing-grid">
              {featured.items.slice(0, 8).map((listing) => (
                <ListingCard listing={listing} locale={locale} key={listing.id} />
              ))}
            </div>
          </div>
        </section>

        <section className="trust-section shell-width">
          <div className="trust-mark" aria-hidden="true">
            i
          </div>
          <div>
            <h2>{t.verificationInactive}</h2>
            <p>{t.verificationBody}</p>
          </div>
          <DemonstrationLabel locale={locale} />
        </section>
      </main>
    </PublicShell>
  );
}
