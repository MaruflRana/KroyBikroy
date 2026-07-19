import { Controller, Get, Inject, Param } from "@nestjs/common";
import { ApiNotFoundResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";

import type { PublicListingDto } from "@kroybikroy/contracts";

import { ListingsService } from "./listings.service.js";

@ApiTags("listings")
@Controller("listings")
export class ListingsController {
  constructor(@Inject(ListingsService) private readonly listings: ListingsService) {}

  @Get(":slug")
  @ApiOkResponse({ description: "A public-safe listing detail projection." })
  @ApiNotFoundResponse({ description: "No publicly visible listing has this slug." })
  listing(@Param("slug") slug: string): Promise<PublicListingDto> {
    return this.listings.getPublicBySlug(slug);
  }
}
