import { PublicShell } from "../../../components/public-shell";
import { SellerLeadsClient } from "../../../components/saved-request-clients";
import { getLocale } from "../../../lib/locale";

export default async function SellerLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path="/seller/leads" query={query}>
      <main className="private-main shell-width">
        <SellerLeadsClient locale={locale} />
      </main>
    </PublicShell>
  );
}
