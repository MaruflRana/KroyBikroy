import { DraftPreviewClient } from "../../../../components/posting-clients";
import { PublicShell } from "../../../../components/public-shell";
import { getLocale } from "../../../../lib/locale";

export default async function PreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ draftId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [route, query] = await Promise.all([params, searchParams]);
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path={`/post/${route.draftId}/preview`} query={query}>
      <main className="private-main shell-width">
        <DraftPreviewClient draftId={route.draftId} locale={locale} />
      </main>
    </PublicShell>
  );
}
