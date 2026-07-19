import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";

import type { PublicCategoryDto } from "@kroybikroy/contracts";

import { CatalogService } from "./catalog.service.js";

@ApiTags("categories")
@Controller("categories")
export class CatalogController {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  @Get()
  @ApiOkResponse({ description: "Active, versioned public categories." })
  categories(): Promise<{ items: PublicCategoryDto[] }> {
    return this.catalog.getCategories();
  }
}
