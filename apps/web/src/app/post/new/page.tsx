import { NewDraftClient } from "../../../components/posting-clients";
import { PublicShell } from "../../../components/public-shell";
import { getLocale } from "../../../lib/locale";

export default async function NewPostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path="/post/new" query={query}>
      <main className="private-main shell-width">
        <NewDraftClient locale={locale} />
      </main>
    </PublicShell>
  );
}
