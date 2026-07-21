import { PublicShell } from "../../../components/public-shell";
import { RequirementsClient } from "../../../components/requirement-clients";
import { getLocale } from "../../../lib/locale";

export default async function RequirementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path="/account/requirements" query={query}>
      <main className="private-main shell-width">
        <RequirementsClient locale={locale} />
      </main>
    </PublicShell>
  );
}
