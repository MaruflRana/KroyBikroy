import { PublicShell } from "../../../../components/public-shell";
import { RequestDetailClient } from "../../../../components/saved-request-clients";
import { getLocale } from "../../../../lib/locale";

export default async function RequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ requestId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ requestId }, query] = await Promise.all([params, searchParams]);
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path={`/account/requests/${requestId}`} query={query}>
      <main className="private-main shell-width">
        <RequestDetailClient locale={locale} requestId={requestId} />
      </main>
    </PublicShell>
  );
}
