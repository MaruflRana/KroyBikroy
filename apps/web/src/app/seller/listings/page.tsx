import { DraftListClient } from "../../../components/posting-clients";
import { PublicShell } from "../../../components/public-shell";
import { getLocale } from "../../../lib/locale";
import { privateCopy } from "../../../lib/private-copy";

export default async function SellerListingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path="/seller/listings" query={query}>
      <main className="private-main shell-width">
        <DraftListClient heading={privateCopy[locale].myListings} locale={locale} />
      </main>
    </PublicShell>
  );
}
