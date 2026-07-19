import Link from "next/link";

import { DemonstrationLabel } from "@kroybikroy/ui";

import { copy } from "../lib/locale";
import { buildUrl } from "../lib/urls";
import { PublicShell } from "./public-shell";

export function UnavailablePage({
  locale,
  destination,
}: {
  locale: "en" | "bn";
  destination: string;
}) {
  const t = copy[locale];
  const path = `/${destination.toLowerCase()}`;
  return (
    <PublicShell locale={locale} path={path}>
      <main className="unavailable-page shell-width">
        <div className="unavailable-card">
          <DemonstrationLabel locale={locale} />
          <div className="unavailable-icon" aria-hidden="true">
            ◇
          </div>
          <p className="eyebrow">{destination}</p>
          <h1>{t.unavailable}</h1>
          <p>{t.unavailableBody}</p>
          <Link className="primary-button" href={buildUrl("/", { lang: locale })}>
            {t.home}
          </Link>
        </div>
      </main>
    </PublicShell>
  );
}
