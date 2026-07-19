import { normalizeComparableText } from "./search.js";

export interface LocationNode {
  id: string;
  active: boolean;
  nameEn: string;
  nameBn: string;
}

export interface LocationAlias {
  alias: string;
  locale: "en" | "bn" | "banglish";
  targetLocationId: string;
  active: boolean;
}

export function resolveLocationAlias(
  query: string,
  nodes: LocationNode[],
  aliases: LocationAlias[],
): LocationNode | null {
  const normalized = normalizeComparableText(query);
  const activeNodeById = new Map(
    nodes.filter((node) => node.active).map((node) => [node.id, node]),
  );
  const matchingAlias = aliases.find(
    (alias) => alias.active && normalizeComparableText(alias.alias) === normalized,
  );

  if (matchingAlias !== undefined) {
    return activeNodeById.get(matchingAlias.targetLocationId) ?? null;
  }

  return (
    nodes.find(
      (node) =>
        node.active &&
        [node.nameEn, node.nameBn].some(
          (candidate) => normalizeComparableText(candidate) === normalized,
        ),
    ) ?? null
  );
}
