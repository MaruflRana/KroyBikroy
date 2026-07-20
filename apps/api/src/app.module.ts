import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";

import { AccountController } from "./account/account.controller.js";
import { AccountService } from "./account/account.service.js";
import { AuthController } from "./auth/auth.controller.js";
import { AuthService } from "./auth/auth.service.js";
import { CsrfGuard } from "./auth/csrf.guard.js";
import { SessionGuard } from "./auth/session.guard.js";
import { CatalogController } from "./catalog/catalog.controller.js";
import { CatalogService } from "./catalog/catalog.service.js";
import { ApiExceptionFilter } from "./common/api-exception.filter.js";
import { DatabaseModule } from "./database/database.module.js";
import { ListingDraftsController } from "./drafts/listing-drafts.controller.js";
import { ListingDraftsService } from "./drafts/listing-drafts.service.js";
import { HealthController } from "./health/health.controller.js";
import { ListingsController } from "./listings/listings.controller.js";
import { ListingsService } from "./listings/listings.service.js";
import { LocationsController } from "./locations/locations.controller.js";
import { LocationsService } from "./locations/locations.service.js";
import { ListingReviewsController } from "./reviews/listing-reviews.controller.js";
import { ListingReviewDecisionService } from "./reviews/listing-review-decision.service.js";
import { ListingReviewsService } from "./reviews/listing-reviews.service.js";
import { ReviewAuthorizationPolicy } from "./reviews/review-authorization.policy.js";
import { ReviewQueueService } from "./reviews/review-queue.service.js";
import { SellerReviewHistoryController } from "./reviews/seller-review-history.controller.js";
import { SellerReviewHistoryService } from "./reviews/seller-review-history.service.js";
import { SearchController } from "./search/search.controller.js";
import { SearchService } from "./search/search.service.js";

@Module({
  imports: [DatabaseModule],
  controllers: [
    HealthController,
    AuthController,
    AccountController,
    ListingDraftsController,
    CatalogController,
    LocationsController,
    SearchController,
    ListingsController,
    ListingReviewsController,
    SellerReviewHistoryController,
  ],
  providers: [
    AuthService,
    AccountService,
    ListingDraftsService,
    SessionGuard,
    CsrfGuard,
    CatalogService,
    LocationsService,
    SearchService,
    ListingsService,
    ListingReviewsService,
    ListingReviewDecisionService,
    ReviewAuthorizationPolicy,
    ReviewQueueService,
    SellerReviewHistoryService,
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
