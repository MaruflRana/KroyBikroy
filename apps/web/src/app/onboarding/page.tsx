import { OnboardingClient } from "../../components/auth-clients";
import { PublicShell } from "../../components/public-shell";
import { getLocale } from "../../lib/locale";
import { safeReturnTo } from "../../lib/return-to";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  const returnTo = safeReturnTo(query.returnTo);
  return (
    <PublicShell locale={locale} path="/onboarding" query={query}>
      <main className="private-main shell-width">
        <OnboardingClient locale={locale} returnTo={returnTo} />
      </main>
    </PublicShell>
  );
}
