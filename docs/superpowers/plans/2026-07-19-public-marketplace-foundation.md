# KroyBikroy Public Marketplace Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the real G4/G5 engineering foundation and a responsive, bilingual, database-backed public marketplace discovery slice.

**Architecture:** Use a strict TypeScript pnpm modular-monolith monorepo with Next.js web, NestJS API/worker, Prisma/PostgreSQL source-of-truth, Redis/BullMQ jobs, explicit shared-package boundaries, public-safe REST DTOs, and deterministic multilingual search. Preserve full-platform module ownership while activating only CatalogLocation, Listings, SearchProjection, and public composition in this slice.

**Tech Stack:** Node.js 24.14.1, pnpm 11.9.0, TypeScript, Next.js App Router, React, NestJS, Prisma, PostgreSQL 17 with pg_trgm, Redis 7, BullMQ, Zod, Vitest, Supertest, Playwright, ESLint, Prettier, Docker Compose.

## Global Constraints

- REST/JSON lives under `/api/v1`; OpenAPI is generated from controller DTOs.
- PostgreSQL is authoritative; Redis is ephemeral; API controllers never expose Prisma models.
- Use common typed listing columns plus governed JSON attributes; never add generic unbounded EAV.
- Public DTOs/search exclude exact coordinates, private identifiers, evidence references, internal notes, and real contact data.
- Every seed listing and displayed count is labelled exactly `Demonstration data`.
- Do not use universal trust, authenticity, ownership, price-fairness, payment-protection, or verification claims.
- Do not activate authentication, posting persistence, messaging, dashboards, verification, evidence upload, moderation, appeals, payments, AI/voice, valuation, fraud prediction, or native applications.
- Critical public routes work from 320px through desktop, use 48px mobile targets, and support complete English/Bangla content.
- Follow red-green-refactor for domain/API behavior and retain command output as completion evidence.

---

## Repository map

- `apps/web`: App Router pages, server API client, locale state, public layouts, and Playwright tests.
- `apps/api`: NestJS controllers and application services for health, catalog/location, listings, and search.
- `apps/worker`: NestJS/BullMQ bootstrap and idempotent projection queue contract.
- `packages/contracts`: transport-safe enums, DTOs, query schemas, and error envelopes.
- `packages/domain`: pure category, location, listing-visibility, search-normalisation, and public-projection rules.
- `packages/ui`: reusable G3 public components and design tokens.
- `packages/config`: Zod-validated API/web/worker environment readers.
- `packages/observability`: safe structured logger and request/trace conventions.
- `packages/testkit`: stable synthetic IDs and factories.
- `prisma`: schema, SQL migration, and deterministic reset-safe seed.
- `scripts`: architecture-boundary and readiness checks.

### Task 1: Reproducible monorepo foundation

**Files:** root workspace/config files, `apps/*/package.json`, `packages/*/package.json`, base source entrypoints, `.github/workflows/ci.yml`, `.env.example`, `docker-compose.yml`.

**Interfaces:** Produces workspace scripts `dev`, `build`, `lint`, `typecheck`, `test`, `test:e2e`, `db:migrate`, `db:seed`; packages export only documented public entrypoints.

- [ ] Initialize Git, write failing architecture checks for forbidden app/package and Prisma imports, and run `pnpm test:architecture` to observe failure before workspace structure exists.
- [ ] Add pinned package manager, workspace globs, strict shared TypeScript config, ESLint flat config, Prettier, ignore files, Docker services, validated environment template, and CI workflow.
- [ ] Scaffold web/API/worker and packages so the architecture check passes; keep entrypoints minimal and buildable.
- [ ] Run `pnpm install`, `pnpm lint`, `pnpm typecheck`, and `pnpm test:architecture`; record actual output.

### Task 2: Pure domain rules under TDD

**Files:** `packages/domain/src/*.ts`, `packages/domain/src/*.test.ts`, `packages/contracts/src/*.ts`, `packages/testkit/src/*.ts`.

**Interfaces:**

```ts
export function isCategoryPubliclyActive(category: CategoryRecord, at: Date): boolean;
export function resolveLocationAlias(
  query: string,
  nodes: LocationNode[],
  aliases: LocationAlias[],
): LocationNode | null;
export function isListingPubliclyVisible(input: ListingVisibilityInput): boolean;
export function toPublicListingDto(record: ListingPublicSource): PublicListingDto;
export function normalizeSearchQuery(query: string, aliases: SearchAlias[]): NormalizedSearchQuery;
```

- [ ] Write focused tests for activation effective dates, Bangla/Banglish/English alias resolution, all non-public listing statuses, inactive category/location visibility, and forbidden public keys.
- [ ] Run the domain test file and confirm failures are caused by missing exports.
- [ ] Implement the smallest pure functions and strict public DTO types needed to pass; reject unknown public attribute keys through category definitions.
- [ ] Run domain tests and workspace typecheck; refactor only while green.

### Task 3: PostgreSQL schema, migration, and deterministic seed

**Files:** `prisma/schema.prisma`, `prisma/migrations/202607190001_initial_marketplace/migration.sql`, `prisma/seed.ts`, `prisma/seed-data.ts`, `packages/testkit/src/ids.ts`.

**Interfaces:** Tables/models cover `Category`, `CategoryAlias`, `CategoryFilterDefinition`, `LocationNode`, `LocationAlias`, `Listing`, `ListingSearchDocument`; stable IDs are exported from testkit.

- [ ] Write a schema validation test that asserts typed price/status/location fields, versioned category configuration, governed JSON attributes, and absence of exact/private listing fields from `ListingSearchDocument`.
- [ ] Run the schema test and confirm failure before the schema exists.
- [ ] Add Prisma models, indexes, foreign keys, status/period enums, pg_trgm extension SQL, and a checked-in initial migration.
- [ ] Seed active/inactive category records, Bangladesh > Dhaka/Chattogram hierarchies, familiar aliases, and at least eight public listings plus non-public lifecycle examples. Use local generated SVG illustration paths and `testDataClass = DEMONSTRATION` on every listing/search document.
- [ ] Run `docker compose config`, `docker compose up -d`, `pnpm db:migrate`, and `pnpm db:seed` twice to prove deterministic reset/upsert behavior.

### Task 4: Catalog, search, listing API under TDD

**Files:** `apps/api/src/modules/catalog-location/*`, `apps/api/src/modules/listings/*`, `apps/api/src/modules/search/*`, `apps/api/src/health/*`, `apps/api/test/*.spec.ts`, `apps/api/src/main.ts`.

**Interfaces:**

```text
GET /api/v1/health
GET /api/v1/categories
GET /api/v1/locations/search?q=
GET /api/v1/locations/:id/children
GET /api/v1/search?q=&category=&location=&sort=
GET /api/v1/listings/:slug
GET /api/docs
```

- [ ] Write failing Supertest cases for health, English/Bangla/Banglish aliases, category filter, descendant-aware location filter, zero-result `items: []` with rescue actions, detail retrieval, 404 envelope, and recursive forbidden-key privacy checks.
- [ ] Run API tests and confirm endpoint-not-found failures.
- [ ] Implement explicit response DTO classes/mappers, repository ports, Prisma adapters, bounded query parsing, request IDs, and Swagger decorators. Do not return Prisma records from controllers.
- [ ] Run API unit/integration tests with the live test database and confirm green; export OpenAPI deterministically.

### Task 5: Worker and projection contract

**Files:** `apps/worker/src/*`, `packages/contracts/src/events.ts`, `apps/worker/src/*.test.ts`.

**Interfaces:** BullMQ queue name `search-projection`; job payload contains only `listingId`, `listingVersion`, `eventId`, `testDataClass`.

- [ ] Write a failing test proving repeated/stale projection jobs are idempotent and contain no private fields.
- [ ] Implement NestJS worker bootstrap, Redis connection validation, safe job schema, and a bounded processor that rebuilds from API-owned persistence adapter semantics.
- [ ] Run worker tests and build; keep Redis non-authoritative.

### Task 6: G3 design system and bilingual public shell

**Files:** `packages/ui/src/*`, `apps/web/src/app/globals.css`, `apps/web/src/content/*`, `apps/web/src/components/*`, `apps/web/src/app/layout.tsx`.

**Interfaces:** UI exports `DemoBanner`, `PublicHeader`, `MobileBottomNav`, `ListingCard`, `LocationSelector`, `SearchBox`, `FilterPanel`, `ZeroResults`, and `SliceUnavailable`.

- [ ] Write component tests for full desktop labels, exact five mobile destinations, locale switch labels, demo disclosure, accessible names, and no prohibited copy.
- [ ] Run component tests and confirm missing-component failures.
- [ ] Implement G3 tokens, typography, 48px targets, visible focus, responsive header/bottom nav, locale provider, and stable content keys. Post/Messages/Account link to active slice-limit routes.
- [ ] Run component tests, lint, and typecheck; verify 320px CSS has no horizontal navigation dependency.

### Task 7: Browser-visible PUB-001 through PUB-006

**Files:** `apps/web/src/app/page.tsx`, `apps/web/src/app/search/page.tsx`, `apps/web/src/app/listing/[slug]/page.tsx`, `apps/web/src/app/categories/page.tsx`, `apps/web/src/app/slice/[feature]/page.tsx`, local assets in `apps/web/public/demo/*`.

**Interfaces:** URL state uses `q`, `category`, `location`, `locale`, and `sort`; detail links retain a `returnTo` search URL.

- [ ] Write failing browser/component tests for homepage, selector/suggestions, filtered results, zero rescue, category-specific facts, listing detail, preserved return state, locale switch, and all local images.
- [ ] Implement server-rendered homepage/search/detail pages backed by `/api/v1`; add resilient build-time/demo fallback only when explicitly labelled and never substitute fake search matches.
- [ ] Add category-correct local SVG assets for property rent/sale/land, electronics, vehicle, service, job, and rental item.
- [ ] Run web tests and production build; inspect desktop and mobile renderings for typography, reflow, focus, and bottom-navigation overlap.

### Task 8: End-to-end verification and handoff

**Files:** `apps/web/e2e/marketplace.spec.ts`, `playwright.config.ts`, `README.md`, generated `apps/api/openapi.json` if policy chooses checked-in output.

**Interfaces:** Playwright starts API/web against seeded PostgreSQL/Redis and tests desktop plus 360px mobile projects.

- [ ] Write and run Playwright tests for desktop bilingual discovery, location/category filtering, detail opening, zero state, and mobile Home/Search/Post/Messages/Account navigation.
- [ ] Complete README with architecture map, public/private boundary, routes/APIs, seed manifest, Windows prerequisites, and exact local commands.
- [ ] Execute in order: `pnpm install`, `docker compose config`, `docker compose up -d`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build`.
- [ ] Start the production web/API processes, use a browser to open `/`, `/search`, and one `/listing/:slug`, and record visible results at desktop/mobile widths.
- [ ] Compare `git status`, file inventory, schema/migration, seed coverage, routes, APIs, and test names against the user’s final-report checklist; report any actual blocker without claiming completion.

## Plan self-review

- Every requested behavior maps to Tasks 2, 4, 6, or 7 and has a named test in Tasks 2, 4, 6, or 8.
- The monorepo, database, Redis, OpenAPI, Docker, migration, deterministic seed, quality commands, and architecture checks map to Tasks 1, 3, 4, 5, and 8.
- Public privacy, demo labelling, prohibited wording, category/location activation, responsive behavior, and deferred-slice honesty appear as global constraints and executable tests.
- Function/type names are consistent between domain, API, and web tasks; no implementation step relies on an undefined later-slice service.
