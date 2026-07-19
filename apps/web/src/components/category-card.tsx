import Link from "next/link";

import type { Locale, PublicCategoryDto } from "@kroybikroy/contracts";

import { buildUrl } from "../lib/urls";

const categoryIcons: Record<string, string> = {
  "property-rent": "⌂",
  "property-sale": "▤",
  "land-plot": "◇",
  "mobile-electronics": "▯",
  vehicle: "▰",
  service: "✦",
  job: "▣",
  "rental-item": "↻",
};

export function CategoryCard({
  category,
  locale,
}: {
  category: PublicCategoryDto;
  locale: Locale;
}) {
  return (
    <Link
      className="category-card"
      href={buildUrl("/search", { lang: locale, category: category.slug })}
    >
      <span className="category-icon" aria-hidden="true">
        {categoryIcons[category.slug] ?? "◇"}
      </span>
      <strong>{category.label[locale]}</strong>
      <small>{category.description[locale]}</small>
    </Link>
  );
}
