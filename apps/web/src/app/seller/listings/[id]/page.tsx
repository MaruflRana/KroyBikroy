import { DraftPreviewClient } from "../../../../components/posting-clients";
import { PublicShell } from "../../../../components/public-shell";
import { getLocale } from "../../../../lib/locale";

export default async function SellerListingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [route, query] = await Promise.all([params, searchParams]);
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path={`/seller/listings/${route.id}`} query={query}>
      <main className="private-main shell-width">
        <DraftPreviewClient draftId={route.id} locale={locale} sellerView />
      </main>
    </PublicShell>
  );
}
