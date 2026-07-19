import { Controller, Get, Inject, Param, Query } from "@nestjs/common";
import { ApiOkResponse, ApiQuery, ApiTags } from "@nestjs/swagger";

import type { PublicLocationDto } from "@kroybikroy/contracts";

import { LocationsService } from "./locations.service.js";

@ApiTags("locations")
@Controller("locations")
export class LocationsController {
  constructor(@Inject(LocationsService) private readonly locations: LocationsService) {}

  @Get("search")
  @ApiQuery({ name: "q", required: false })
  @ApiOkResponse({ description: "Canonical locations resolved from familiar aliases." })
  search(@Query("q") query = ""): Promise<{ items: PublicLocationDto[] }> {
    return this.locations.search(query);
  }

  @Get(":id/children")
  @ApiOkResponse({ description: "Active direct children of a canonical location." })
  children(@Param("id") id: string): Promise<{ items: PublicLocationDto[] }> {
    return this.locations.children(id);
  }
}
