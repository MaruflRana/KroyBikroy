import { Inject, Injectable } from "@nestjs/common";

import type { PublicLocationDto } from "@kroybikroy/contracts";
import { normalizeComparableText } from "@kroybikroy/domain";

import { PrismaService } from "../database/prisma.service.js";

interface LocationWithParent {
  id: string;
  slug: string;
  type: PublicLocationDto["type"];
  canonicalNameEn: string;
  canonicalNameBn: string;
  parent: LocationWithParent | null;
}

function toPath(location: LocationWithParent): { en: string; bn: string } {
  const en: string[] = [];
  const bn: string[] = [];
  let current: LocationWithParent | null = location;
  while (current) {
    en.unshift(current.canonicalNameEn);
    bn.unshift(current.canonicalNameBn);
    current = current.parent;
  }
  return { en: en.join(", "), bn: bn.join(", ") };
}

function toDto(location: LocationWithParent): PublicLocationDto {
  return {
    id: location.id,
    slug: location.slug,
    type: location.type,
    canonicalNameEn: location.canonicalNameEn,
    canonicalNameBn: location.canonicalNameBn,
    label: { en: location.canonicalNameEn, bn: location.canonicalNameBn },
    path: toPath(location),
    approximate: true,
  };
}

const parentTree = {
  select: {
    id: true,
    slug: true,
    type: true,
    canonicalNameEn: true,
    canonicalNameBn: true,
    parent: {
      select: {
        id: true,
        slug: true,
        type: true,
        canonicalNameEn: true,
        canonicalNameBn: true,
        parent: {
          select: {
            id: true,
            slug: true,
            type: true,
            canonicalNameEn: true,
            canonicalNameBn: true,
            parent: {
              select: {
                id: true,
                slug: true,
                type: true,
                canonicalNameEn: true,
                canonicalNameBn: true,
                parent: {
                  select: {
                    id: true,
                    slug: true,
                    type: true,
                    canonicalNameEn: true,
                    canonicalNameBn: true,
                  },
                },
              },
            },
          },
        },
      },
    },
  },
} as const;

@Injectable()
export class LocationsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async search(rawQuery: string): Promise<{ items: PublicLocationDto[] }> {
    const query = normalizeComparableText(rawQuery);
    if (!query) {
      const areas = await this.prisma.locationNode.findMany({
        where: { active: true, type: { in: ["CITY", "AREA"] } },
        ...parentTree,
        orderBy: { canonicalNameEn: "asc" },
        take: 12,
      });
      return { items: areas.map(toDto) };
    }

    const aliasMatches = await this.prisma.locationAlias.findMany({
      where: {
        active: true,
        normalizedAlias: { contains: query, mode: "insensitive" },
        targetLocation: { active: true },
      },
      select: { targetLocationId: true, normalizedAlias: true },
      take: 20,
    });
    const nameMatches = await this.prisma.locationNode.findMany({
      where: {
        active: true,
        OR: [
          { canonicalNameEn: { contains: rawQuery, mode: "insensitive" } },
          { canonicalNameBn: { contains: rawQuery, mode: "insensitive" } },
          { slug: { contains: query, mode: "insensitive" } },
        ],
      },
      select: { id: true },
      take: 20,
    });
    const orderedIds = [
      ...aliasMatches
        .sort((a, b) => Number(b.normalizedAlias === query) - Number(a.normalizedAlias === query))
        .map((item) => item.targetLocationId),
      ...nameMatches.map((item) => item.id),
    ];
    const uniqueIds = [...new Set(orderedIds)].slice(0, 12);
    if (uniqueIds.length === 0) return { items: [] };

    const locations = await this.prisma.locationNode.findMany({
      where: { id: { in: uniqueIds }, active: true },
      ...parentTree,
    });
    const byId = new Map(locations.map((location) => [location.id, location]));
    return {
      items: uniqueIds.flatMap((id) => {
        const location = byId.get(id);
        return location ? [toDto(location)] : [];
      }),
    };
  }

  async children(parentId: string): Promise<{ items: PublicLocationDto[] }> {
    const locations = await this.prisma.locationNode.findMany({
      where: { parentId, active: true },
      ...parentTree,
      orderBy: { canonicalNameEn: "asc" },
    });
    return { items: locations.map(toDto) };
  }
}
