import { NotificationsClient } from "../../../components/conversation-notification-clients";
import { PublicShell } from "../../../components/public-shell";
import { getLocale } from "../../../lib/locale";

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const locale = getLocale(query.lang);
  return (
    <PublicShell locale={locale} path="/account/notifications" query={query}>
      <main className="private-main shell-width">
        <NotificationsClient locale={locale} />
      </main>
    </PublicShell>
  );
}
