import { ConversationDetailClient } from "../../../../components/conversation-notification-clients";
import { PublicShell } from "../../../../components/public-shell";
import { getLocale } from "../../../../lib/locale";

export default async function ConversationPage({
  params,
  searchParams,
}: {
  params: Promise<{ conversationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ conversationId }, query] = await Promise.all([params, searchParams]);
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path={`/account/messages/${conversationId}`} query={query}>
      <main className="private-main shell-width">
        <ConversationDetailClient conversationId={conversationId} locale={locale} />
      </main>
    </PublicShell>
  );
}
