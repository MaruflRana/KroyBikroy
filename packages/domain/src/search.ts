export interface SearchAlias {
  alias: string;
  canonicalTerm: string;
  kind: "CATEGORY" | "LOCATION" | "KEYWORD";
  locale: "en" | "bn" | "banglish";
}

export interface NormalizedSearchQuery {
  raw: string;
  normalized: string;
  tokens: string[];
  canonicalTerms: string[];
  matchedAliases: SearchAlias[];
}

export function normalizeComparableText(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeSearchQuery(query: string, aliases: SearchAlias[]): NormalizedSearchQuery {
  const normalized = normalizeComparableText(query);
  const paddedQuery = ` ${normalized} `;
  const matchedAliases = aliases.filter((alias) => {
    const normalizedAlias = normalizeComparableText(alias.alias);
    return normalizedAlias.length > 0 && paddedQuery.includes(` ${normalizedAlias} `);
  });

  return {
    raw: query,
    normalized,
    tokens: normalized.length === 0 ? [] : normalized.split(" "),
    canonicalTerms: [...new Set(matchedAliases.map((alias) => alias.canonicalTerm))],
    matchedAliases,
  };
}
