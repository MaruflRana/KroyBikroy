import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";

import { CatalogController } from "./catalog/catalog.controller.js";
import { CatalogService } from "./catalog/catalog.service.js";
import { ApiExceptionFilter } from "./common/api-exception.filter.js";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health/health.controller.js";
import { ListingsController } from "./listings/listings.controller.js";
import { ListingsService } from "./listings/listings.service.js";
import { LocationsController } from "./locations/locations.controller.js";
import { LocationsService } from "./locations/locations.service.js";
import { SearchController } from "./search/search.controller.js";
import { SearchService } from "./search/search.service.js";

@Module({
  imports: [DatabaseModule],
  controllers: [
    HealthController,
    CatalogController,
    LocationsController,
    SearchController,
    ListingsController,
  ],
  providers: [
    CatalogService,
    LocationsService,
    SearchService,
    ListingsService,
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
