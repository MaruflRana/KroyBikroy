import { Controller, Get, Inject, Query } from "@nestjs/common";
import { ApiOkResponse, ApiQuery, ApiTags } from "@nestjs/swagger";

import type { SearchResponseDto } from "@kroybikroy/contracts";

import { SearchService, type PublicSearchInput } from "./search.service.js";

@ApiTags("search")
@Controller("search")
export class SearchController {
  constructor(@Inject(SearchService) private readonly searchService: SearchService) {}

  @Get()
  @ApiQuery({ name: "q", required: false })
  @ApiQuery({ name: "category", required: false })
  @ApiQuery({ name: "location", required: false })
  @ApiQuery({ name: "sort", required: false, enum: ["newest", "price_asc", "price_desc"] })
  @ApiOkResponse({ description: "Public-safe marketplace discovery results." })
  search(
    @Query("q") q?: string,
    @Query("category") category?: string,
    @Query("location") location?: string,
    @Query("sort") sort?: string,
  ): Promise<SearchResponseDto> {
    const safeSort =
      sort === "price_asc" || sort === "price_desc" || sort === "newest" ? sort : undefined;
    const input: PublicSearchInput = {};
    if (q !== undefined) input.q = q;
    if (category !== undefined) input.category = category;
    if (location !== undefined) input.location = location;
    if (safeSort !== undefined) input.sort = safeSort;
    return this.searchService.search(input);
  }
}
