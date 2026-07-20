import Link from "next/link";
import { notFound } from "next/navigation";

import { DemonstrationLabel, Money } from "@kroybikroy/ui";

import { AttributeList } from "../../../components/attribute-list";
import { PublicShell } from "../../../components/public-shell";
import { ListingInteractionActions } from "../../../components/saved-request-clients";
import { getListing } from "../../../lib/api";
import { copy, getLocale } from "../../../lib/locale";
import { buildUrl } from "../../../lib/urls";

export const dynamic = "force-dynamic";

type ListingParameters = Promise<{ slug: string }>;
type ListingSearchParameters = Promise<Record<string, string | string[] | undefined>>;

export default async function ListingPage({
  params,
  searchParams,
}: {
  params: ListingParameters;
  searchParams: ListingSearchParameters;
}) {
  const [{ slug }, parameters] = await Promise.all([params, searchParams]);
  const locale = getLocale(parameters.lang);
  const listing = await getListing(slug);
  if (!listing) notFound();
  const t = copy[locale];

  return (
    <PublicShell locale={locale} path={`/listing/${slug}`} query={parameters}>
      <main className="detail-page shell-width">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href={buildUrl("/", { lang: locale })}>{t.home}</Link>
          <span>›</span>
          <Link href={buildUrl("/search", { lang: locale, category: listing.category.slug })}>
            {listing.category.label[locale]}
          </Link>
          <span>›</span>
          <span>{listing.publicLocation.label[locale]}</span>
        </nav>
        <div className="detail-layout">
          <div className="detail-main">
            <div className="detail-image">
              <img src={listing.imagePath} alt="" width="1120" height="720" />
              <DemonstrationLabel locale={locale} />
            </div>
            <section className="detail-content-card">
              <p className="eyebrow">{listing.category.label[locale]}</p>
              <h1>{listing.title[locale]}</h1>
              <p className="detail-location">
                <span aria-hidden="true">⌖</span> {listing.publicLocation.label[locale]} ·{" "}
                {t.approximateLocation}
              </p>
              <Money
                amountMinor={listing.price.amountMinor}
                period={listing.price.period}
                locale={locale}
              />
            </section>
            <section className="detail-content-card">
              <h2>{t.details}</h2>
              <AttributeList attributes={listing.publicAttributes} locale={locale} />
            </section>
            <section className="detail-content-card prose-card">
              <h2>{t.about}</h2>
              <p>{listing.description[locale]}</p>
            </section>
          </div>
          <aside className="detail-aside">
            <div className="seller-card">
              <DemonstrationLabel locale={locale} />
              <p className="eyebrow">{t.sellerType}</p>
              <h2>{listing.sellerType.charAt(0) + listing.sellerType.slice(1).toLowerCase()}</h2>
              <p>
                {t.verificationInactive}.{" "}
                {locale === "bn"
                  ? "এই স্লাইসে কোনো পাবলিক যোগাযোগ তথ্য দেখানো হয় না।"
                  : "No public contact details are shown in this slice."}
              </p>
              <ListingInteractionActions listing={listing} locale={locale} />
            </div>
            <div className="safety-card">
              <strong>
                {locale === "bn" ? "পাবলিক তথ্যের সীমা" : "Public information boundary"}
              </strong>
              <p>
                {locale === "bn"
                  ? "সঠিক ব্যক্তিগত ঠিকানা, ফোন, পরিচয়পত্র ও প্রমাণ এই পাবলিক ভিউতে নেই।"
                  : "Exact private address, phone, identity data, and evidence are not present in this public view."}
              </p>
            </div>
          </aside>
        </div>
      </main>
    </PublicShell>
  );
}
