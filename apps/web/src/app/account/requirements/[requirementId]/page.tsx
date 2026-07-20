import { PublicShell } from "../../../../components/public-shell";
import { RequirementDetailClient } from "../../../../components/requirement-clients";
import { getLocale } from "../../../../lib/locale";

export default async function RequirementPage({
  params,
  searchParams,
}: {
  params: Promise<{ requirementId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ requirementId }, query] = await Promise.all([params, searchParams]);
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path={`/account/requirements/${requirementId}`} query={query}>
      <main className="private-main shell-width">
        <RequirementDetailClient locale={locale} requirementId={requirementId} />
      </main>
    </PublicShell>
  );
}
