import { UnavailablePage } from "../../components/unavailable-page";
import { getLocale } from "../../lib/locale";

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parameters = await searchParams;
  return <UnavailablePage locale={getLocale(parameters.lang)} destination="Messages" />;
}
