import { VerifyPhoneClient } from "../../components/auth-clients";
import { PublicShell } from "../../components/public-shell";
import { getLocale } from "../../lib/locale";

export default async function VerifyPhonePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  const challengeId = typeof query.challenge === "string" ? query.challenge : "";
  return (
    <PublicShell locale={locale} path="/verify-phone" query={{ lang: query.lang }}>
      <main className="private-main shell-width">
        <VerifyPhoneClient challengeId={challengeId} locale={locale} />
      </main>
    </PublicShell>
  );
}
