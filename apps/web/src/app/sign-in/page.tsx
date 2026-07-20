import { SignInClient } from "../../components/auth-clients";
import { PublicShell } from "../../components/public-shell";
import { getLocale } from "../../lib/locale";
import { safeReturnTo } from "../../lib/return-to";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  const returnTo = safeReturnTo(query.returnTo);
  return (
    <PublicShell locale={locale} path="/sign-in" query={query}>
      <main className="private-main shell-width">
        <SignInClient locale={locale} returnTo={returnTo} />
      </main>
    </PublicShell>
  );
}
