import { ConversationsClient } from "../../components/conversation-notification-clients";
import { PublicShell } from "../../components/public-shell";
import { getLocale } from "../../lib/locale";

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parameters = await searchParams;
  const locale = getLocale(parameters.lang);
  return (
    <PublicShell locale={locale} path="/messages" query={parameters}>
      <main className="private-main shell-width">
        <ConversationsClient locale={locale} />
      </main>
    </PublicShell>
  );
}
