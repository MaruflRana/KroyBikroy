import { PublicShell } from "../../../../components/public-shell";
import { RequirementFormClient } from "../../../../components/requirement-clients";
import { getLocale } from "../../../../lib/locale";

export default async function NewRequirementPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path="/account/requirements/new" query={query}>
      <main className="private-main shell-width">
        <RequirementFormClient locale={locale} />
      </main>
    </PublicShell>
  );
}
