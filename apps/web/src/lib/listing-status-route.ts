import type { Locale, SellerListingStatus } from "@kroybikroy/contracts";

export function listingStatusRoute(
  listingId: string,
  locale: Locale,
  status: SellerListingStatus,
): string {
  const encodedId = encodeURIComponent(listingId);
  if (status === "DRAFT" || status === "NEEDS_REVISION") {
    return `/post/${encodedId}?lang=${locale}`;
  }
  if (status === "SUBMITTED") {
    return `/post/${encodedId}/submitted?lang=${locale}`;
  }
  return `/seller/listings/${encodedId}?lang=${locale}`;
}
