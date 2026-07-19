import { AccountClient } from "../../components/auth-clients";
import { PublicShell } from "../../components/public-shell";
import { getLocale } from "../../lib/locale";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parameters = await searchParams;
  const locale = getLocale(parameters.lang);
  return (
    <PublicShell locale={locale} path="/account" query={parameters}>
      <main className="private-main shell-width">
        <AccountClient locale={locale} />
      </main>
    </PublicShell>
  );
}
