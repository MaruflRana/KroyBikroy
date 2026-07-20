import { PublicShell } from "../../../components/public-shell";
import { MatchingRequirementsClient } from "../../../components/requirement-clients";
import { getLocale } from "../../../lib/locale";

export default async function SellerRequirementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path="/seller/requirements" query={query}>
      <main className="private-main shell-width">
        <MatchingRequirementsClient locale={locale} />
      </main>
    </PublicShell>
  );
}
