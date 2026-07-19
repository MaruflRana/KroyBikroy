import { OnboardingClient } from "../../components/auth-clients";
import { PublicShell } from "../../components/public-shell";
import { getLocale } from "../../lib/locale";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path="/onboarding" query={query}>
      <main className="private-main shell-width">
        <OnboardingClient locale={locale} />
      </main>
    </PublicShell>
  );
}
