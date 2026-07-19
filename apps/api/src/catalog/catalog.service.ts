import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import type { PublicAttributeValue, PublicCategoryDto } from "@kroybikroy/contracts";

import { PrismaService } from "../database/prisma.service.js";

function allowedValues(value: Prisma.JsonValue | null): PublicAttributeValue[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is PublicAttributeValue =>
      typeof item === "string" || typeof item === "number" || typeof item === "boolean",
  );
}

@Injectable()
export class CatalogService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getCategories(): Promise<{ items: PublicCategoryDto[] }> {
    const categories = await this.prisma.category.findMany({
      where: { active: true, versions: { some: { active: true } } },
      include: {
        versions: {
          where: { active: true },
          take: 1,
          include: { filters: { where: { active: true }, orderBy: { sortOrder: "asc" } } },
        },
      },
      orderBy: { slug: "asc" },
    });

    return {
      items: categories.flatMap((category) => {
        const version = category.versions[0];
        if (!version) return [];
        return [
          {
            id: category.id,
            slug: category.slug,
            label: { en: version.labelEn, bn: version.labelBn },
            description: { en: version.descriptionEn, bn: version.descriptionBn },
            supportedModes: version.supportedModes,
            filters: version.filters.map((filter) => ({
              fieldId: filter.fieldId,
              label: { en: filter.labelEn, bn: filter.labelBn },
              type: filter.type,
              allowedValues: allowedValues(filter.allowedValues),
            })),
          },
        ];
      }),
    };
  }
}
