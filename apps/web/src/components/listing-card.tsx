import Link from "next/link";

import type { Locale, PublicListingDto } from "@kroybikroy/contracts";
import { DemonstrationLabel, Money } from "@kroybikroy/ui";

import { buildUrl } from "../lib/urls";

export function ListingCard({ listing, locale }: { listing: PublicListingDto; locale: Locale }) {
  return (
    <article className="listing-card">
      <Link href={buildUrl(`/listing/${listing.slug}`, { lang: locale })}>
        <div className="listing-image-wrap">
          <img src={listing.imagePath} alt="" width="640" height="420" />
          <DemonstrationLabel locale={locale} />
        </div>
        <div className="listing-card-body">
          <p className="eyebrow">{listing.category.label[locale]}</p>
          <h3>{listing.title[locale]}</h3>
          <p className="listing-location">
            <span aria-hidden="true">⌖</span> {listing.publicLocation.label[locale]}
          </p>
          <Money
            amountMinor={listing.price.amountMinor}
            period={listing.price.period}
            locale={locale}
          />
        </div>
      </Link>
    </article>
  );
}
