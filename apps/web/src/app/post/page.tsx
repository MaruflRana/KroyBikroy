import { DraftListClient } from "../../components/posting-clients";
import { PublicShell } from "../../components/public-shell";
import { getLocale } from "../../lib/locale";

export default async function PostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parameters = await searchParams;
  const locale = getLocale(parameters.lang);
  return (
    <PublicShell locale={locale} path="/post" query={parameters}>
      <main className="private-main shell-width">
        <DraftListClient locale={locale} />
      </main>
    </PublicShell>
  );
}
