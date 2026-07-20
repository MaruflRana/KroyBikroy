# KroyBikroy Slice 3.1 Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden PR #2 so published user-created listings are immutable-snapshot sourced, review relationships are database-exact, and the operations queue is stably cursor paginated without expanding Slice 3 scope.

**Architecture:** The approval transaction records an explicit publication binding to the approved `SUBMISSION` version, decision, and resulting approval version. The worker resolves that binding, validates the immutable snapshot, and writes every public content field into `ListingSearchDocument`; public search and detail map only that projection after checking authoritative state and binding. A focused queue service uses a versioned opaque cursor over `(createdAt DESC, id DESC)`, with the status filter embedded in the cursor context.

**Tech Stack:** pnpm 11 monorepo, TypeScript 6, NestJS, Next.js App Router, Prisma 6/PostgreSQL, Vitest/Supertest, Playwright, Docker Compose.

## Global Constraints

- Start from `d168ef006f877978b6fcfc9b37b831973ee006e6` on `feature/listing-review-and-publication`; base is `464dafe92ead31899b626d78639ccfdabe7d7694` on `main`.
- Preserve all existing Slice 1-3 public contracts, privacy controls, seller publication denial, deterministic demonstration seed, and stable error envelope.
- Do not edit the two existing Slice 3 migrations or any already-merged migration; add one migration only.
- Do not add uploads, evidence verification, messaging, payments, appeals, policy administration, or another product domain.
- Use red-green-refactor for each behavior; do not weaken or delete existing tests.
- Use no new dependency: the cursor is versioned JSON encoded with Node `Buffer`, validated structurally, and opaque to clients.
- Do not force-push, create another PR, merge PR #2, or start the next slice.

## Execution record

- Red commit `f5c9ddf` captured the expected projection-field, missing cursor module, missing binding schema/migration, queue-envelope, and mutable-public-detail failures before implementation.
- Exact PostgreSQL binding regressions were integrated into the existing real-database `listing-review-api.test.ts` harness instead of creating a second overlapping fixture file. The clean and upgrade migration procedures were executed directly from the documented PowerShell commands instead of retaining a one-use script.
- Clean path: all 8 migrations applied from zero; seed and preservation checks passed; counts were 8 categories, 15 locations, 8 listings, and 8 projections, with zero invalid seeded projection bindings.
- Upgrade path: exact head `d168ef006f877978b6fcfc9b37b831973ee006e6` applied 7 migrations and its original 20-test review suite created representative data. Before/after counts stayed 29 listings, 66 versions, 21 cases, 5 decisions, and 10 projections. The hardening migration produced one bound user publication and zero invalid case, decision, resulting-version, publication, eligible-projection, or snapshot-content relationships. Seed preservation and 36 post-upgrade focused tests passed. Both temporary databases and worktrees were removed.
- Independent full-diff review found zero Critical, two Important, and five Minor findings at head `4f63a71`. Regression-led follow-up changed the projection binding to `ON UPDATE RESTRICT`, restored the exact legacy draft DTO boundary through separate seller lifecycle routes, added queue indexes and a restricted queue select, serialized seller publication polling, named every queue table column, and made the mobile read-only browser check compare the same reviewer at desktop and mobile widths. Fresh-database draft/review suites and both focused browser journeys passed after these changes.
- Repeat full-diff review at `bea91c5` found zero Critical, one Important, and one Minor finding: seller publication readiness checked only a numeric version, and seller queries loaded more decision fields than their DTOs used. A failing real-database regression now proves that an unbound projection remains `PREPARING_PUBLICATION`; seller readiness matches the complete publication tuple, and focused query-boundary tests keep restricted decision notes and reviewer identities out of seller query results.
- The first pushed hardening head exposed a Linux-only shared-database race: Vitest ran API files in parallel while one negative test intentionally retired the governed category version used by another file. `vitest.config.ts` now disables file-level parallelism so database-backed files traverse the single migrated seed deterministically without weakening assertions; the fresh-database 206-test suite passes with that configuration.

---

### Task 1: Expose publication drift and exact-binding gaps

**Files:**

- Modify: `apps/api/test/listing-review-api.test.ts`
- Modify: `apps/api/test/public-marketplace.spec.ts`
- Modify: `apps/worker/src/listing-publication.projection.test.ts`
- Modify: `apps/worker/src/outbox.processor.test.ts`
- Modify: `prisma/schema.test.ts`
- Create: `prisma/exact-review-bindings.test.ts`

**Interfaces:**

- Tests create one approved user listing, process its exact `listing.published.v1` event, mutate current `Listing` content, and assert unchanged search/detail DTOs.
- Database tests issue real Prisma/raw SQL inserts and expect PostgreSQL constraint rejection for cross-listing case, reviewed version, resulting version, duplicate submission case, and duplicate cycle.

- [ ] **Step 1: Write snapshot-source regressions**

  Add assertions for title, description, price, location labels, public attributes, and forbidden review/internal keys before and after direct current-row mutation. Add missing-snapshot and mismatched-projection cases that expect absence/404.

- [ ] **Step 2: Run snapshot tests in red state**

  Run `pnpm exec vitest run apps/api/test/listing-review-api.test.ts apps/api/test/public-marketplace.spec.ts apps/worker/src/outbox.processor.test.ts` and confirm failures show public mapping still reads mutable `Listing` fields or accepts incomplete bindings.

- [ ] **Step 3: Write database-binding regressions**

  Create two synthetic listings and versions inside a rollback-safe test fixture. Insert valid same-listing relationships once, then assert invalid composite combinations reject while unique submission/cycle constraints continue rejecting duplicates.

- [ ] **Step 4: Run binding tests in red state**

  Run `pnpm exec vitest run prisma/exact-review-bindings.test.ts prisma/schema.test.ts` and confirm cross-listing inserts currently succeed or the expected new migration/schema declarations are absent.

- [ ] **Step 5: Commit the red tests**

  Stage only the focused tests and commit `test: expose Slice 3 publication binding gaps`.

### Task 2: Bind public projection to the exact approved snapshot

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260720183000_slice_3_1_publication_bindings/migration.sql`
- Modify: `apps/api/src/reviews/listing-review-decision.service.ts`
- Create: `apps/worker/src/publication-snapshot.resolver.ts`
- Modify: `apps/worker/src/listing-publication.projection.ts`
- Modify: `apps/worker/src/outbox.processor.ts`
- Modify: `apps/api/src/listings/public-listing.mapper.ts`
- Modify: `apps/api/src/listings/listings.service.ts`
- Modify: `apps/api/src/search/search.service.ts`
- Modify: `prisma/seed-data.ts`
- Modify: `prisma/seed.ts`

**Interfaces:**

- `resolvePublicationSnapshot(transaction, binding)` returns a validated approved decision/submission/result tuple for one listing or throws a safe operational error.
- `buildPublicSearchProjection(input)` returns every public DTO content field plus internal projection-binding identifiers; it never copies owner/reviewer/reason/note/audit/idempotency/outbox/session/phone/exact-location data.
- `mapPublicListing(document)` accepts a projection payload and uses `Listing` only for authoritative availability checks performed by the query service.

- [ ] **Step 1: Add explicit publication scalars and one additive migration**

  Add listing-level approved submission, publication decision, resulting publication version, and numeric projection-version fields. Add projection-level matching binding fields and the public fields missing from `ListingSearchDocument` (description, public location label/id, image, slug, and published time). Backfill seeded projection fields from deterministic seeded listings and existing decisions from their exact cases/results without altering valid rows.

- [ ] **Step 2: Add composite unique keys and foreign keys**

  Enforce `(submissionVersionId, listingId) -> ListingVersion(id, listingId)`, `(caseId, reviewedSubmissionVersionId, listingId) -> ListingReviewCase(id, submissionVersionId, listingId)`, `(resultingListingVersionId, listingId) -> ListingVersion(id, listingId)`, and the listing/public-projection tuple back to the exact approved decision/submission/result. Retain `RESTRICT` for immutable review history.

- [ ] **Step 3: Bind approval atomically**

  In the existing decision transaction, create the result version and decision with `listingId`, then compare-and-set the listing publication binding before emitting the outbox event. Keep decision idempotency and seller direct-publication denial unchanged.

- [ ] **Step 4: Resolve and project only the approved snapshot**

  Move decision/submission/result checks from the outbox processor into `publication-snapshot.resolver.ts`. Build the projection from `reviewedSubmissionVersion.snapshot`; use current rows only for active-reference and authoritative-state validation. Throw before upsert when any binding or snapshot field is missing/mismatched so the fenced event becomes safely retryable.

- [ ] **Step 5: Map both search and detail from the projection**

  Query only documents whose binding/version tuple matches the authoritative listing tuple. Map public content from `ListingSearchDocument`; retain seeded compatibility through null review bindings and deterministic seeded projection content.

- [ ] **Step 6: Run focused green tests**

  Run `pnpm exec vitest run apps/worker/src/listing-publication.projection.test.ts apps/worker/src/outbox.processor.test.ts apps/api/test/public-marketplace.spec.ts apps/api/test/listing-review-api.test.ts prisma/exact-review-bindings.test.ts prisma/schema.test.ts` and require zero failures.

- [ ] **Step 7: Commit implementation and constraints**

  Commit public binding/projection changes as `feat: bind public listings to approved snapshots`, then the additive constraint migration and its tests as `feat: enforce exact review version relationships` if the diff remains independently reviewable.

### Task 3: Add stable opaque cursor pagination

**Files:**

- Create: `apps/api/src/reviews/review-queue-cursor.ts`
- Create: `apps/api/src/reviews/review-queue-cursor.test.ts`
- Create: `apps/api/src/reviews/review-queue.service.ts`
- Modify: `apps/api/src/reviews/listing-reviews.service.ts`
- Modify: `apps/api/src/reviews/listing-reviews.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `packages/contracts/src/listing-review.ts`
- Modify: `packages/contracts/src/listing-review.test.ts`
- Modify: `apps/api/src/common/openapi.schemas.ts`
- Modify: `apps/api/test/listing-review-api.test.ts`
- Modify: `apps/api/test/private-openapi.test.ts`

**Interfaces:**

- `decodeReviewQueueCursor(value, expectedStatus)` returns `{ createdAt: Date; id: string }` only for cursor version 1 and the exact normalized filter context.
- `ReviewQueueService.queue(userId, { status, limit, cursor })` returns `{ activeRole, items, nextCursor, hasMore, testDataLabel }`.
- Ordering is exactly `createdAt DESC, id DESC`; default limit is 25 and maximum limit is 100. Out-of-range/non-integer limits and invalid/mismatched cursors return the existing 400 validation envelope.

- [ ] **Step 1: Write cursor codec and API tests first**

  Cover default/maximum limit, over-maximum rejection, first/next page, no duplicates, equal timestamp ID tie-break, filtered traversal, cursor/filter mismatch, malformed cursor, concurrent newer insert semantics, and revoked-role denial before query execution.

- [ ] **Step 2: Run pagination tests in red state**

  Run `pnpm exec vitest run apps/api/src/reviews/review-queue-cursor.test.ts apps/api/test/listing-review-api.test.ts -t "queue|cursor|limit|revoked"` and confirm the old fixed-100 response lacks the cursor envelope.

- [ ] **Step 3: Implement codec and query service**

  Authorize first, validate filter/limit/cursor second, fetch `limit + 1` cases with the keyset predicate `(createdAt < cursor.createdAt) OR (createdAt = cursor.createdAt AND id < cursor.id)`, map only the requested page, and encode the last returned row when another row exists.

- [ ] **Step 4: Complete transport and OpenAPI contracts**

  Add `nextCursor: string | null` and `hasMore: boolean`, document `status`, `limit`, and `cursor` query parameters, and assert the response schema has no extra properties.

- [ ] **Step 5: Run focused API green tests**

  Run the cursor unit test, listing review API test, private OpenAPI test, and contract test files independently and require zero failures.

- [ ] **Step 6: Commit pagination API**

  Commit `feat: paginate listing review queue`.

### Task 4: Add operations queue pagination UI with bounded decomposition

**Files:**

- Create: `apps/web/src/components/operations-review-queue.tsx`
- Modify: `apps/web/src/components/operations-review-clients.tsx`
- Modify: `apps/web/e2e/listing-review-publication.spec.ts`
- Modify: `apps/web/src/app/globals.css` only if existing action styles cannot express the controls.

**Interfaces:**

- `OperationsReviewQueueClient` owns filter, cursor, accumulated unique rows, loading, and error state.
- `ReviewQueueTable` renders the current unique items and empty state.
- `ReviewPaginationControls` exposes a keyboard-native button whose disabled/loading text is explicit and preserves the active status filter.

- [ ] **Step 1: Write the browser pagination regression**

  Seed enough queued cases through the existing synthetic helper, open the operations queue, assert the initial page, activate `Next page`, assert appended unique rows, and change status to prove cursor/items reset.

- [ ] **Step 2: Run the focused browser test in red state**

  Run `pnpm exec playwright test apps/web/e2e/listing-review-publication.spec.ts --project=desktop-chromium -g "review queue pagination"` and confirm the pagination control is absent.

- [ ] **Step 3: Extract and implement the queue UI**

  Move queue-only rendering out of the case/decision component file. Fetch `limit=25`, append by case ID, preserve status on next-page calls, reset on filter change, show initial/next-page loading separately, and keep mobile mutation controls absent.

- [ ] **Step 4: Run focused UI verification**

  Run web typecheck plus the focused desktop pagination test and existing mobile read-only test.

- [ ] **Step 5: Commit the UI extraction**

  Commit `refactor: isolate paginated review queue`.

### Task 5: Verify migrations, races, and seed preservation

**Files:**

- Create: `scripts/verify-slice-3-1-migrations.ps1`
- Modify: `scripts/verify-seed-preserves-data.ts` only if the new publication fields need an additional sentinel assertion.
- Modify: focused source/tests only for a reproduced race.

**Interfaces:**

- The PowerShell verifier creates explicitly named temporary databases, reports only row counts/integrity booleans, and removes those databases in `finally`.
- The upgrade path stops at `20260720143000_backfill_submitted_review_cases`, seeds representative published/revision/rejected/pending-event rows, applies the one hardening migration, and validates bindings/projections.

- [ ] **Step 1: Implement the migration verifier**

  Use `createdb`/`dropdb` through the configured PostgreSQL container or `psql` with explicit validated names. Never print connection secrets or row content.

- [ ] **Step 2: Run clean installation verification**

  Apply all migrations from zero, seed, run `pnpm db:seed:verify`, and record counts for seeded listings, projections, cases, decisions, versions, and outbox events.

- [ ] **Step 3: Run exact-head upgrade verification**

  Apply migrations only through the current PR head, insert the four representative lifecycle states, apply the new migration, and assert exact composite binding plus unchanged public projections and row counts.

- [ ] **Step 4: Re-check transaction races**

  Rerun approval/outbox fencing, stale event, claim/idempotency, revision/resubmission, and concurrent-insert cursor tests. Add a failing regression before any race fix.

- [ ] **Step 5: Commit migration verification**

  Commit `test: harden review publication boundaries`.

### Task 6: Document the hardening and retained debt

**Files:**

- Modify: `README.md`
- Modify: `docs/adr/0003-listing-review-and-controlled-publication.md`
- Modify: `docs/superpowers/plans/2026-07-20-listing-review-and-controlled-publication.md` only where the implemented contract is now stale.

**Interfaces:**

- Documentation states immutable snapshot source of truth, composite bindings, `(createdAt DESC, id DESC)` pagination, PowerShell migration commands, retained large-file debt, and unchanged Slice 3 exclusions.

- [ ] **Step 1: Update architecture and API documentation**

  Record the new queue envelope/default/max and explain why seeded documents use the compatibility path while user-created documents require exact review bindings.

- [ ] **Step 2: Record deliberate non-refactors**

  State that `listing-drafts.service.ts`, the atomic decision transaction, and `posting-clients.tsx` remain intact because this pass does not change their cohesive flows and splitting them would create behavior risk without isolating a hardening boundary.

- [ ] **Step 3: Scan documentation**

  Search for unsupported performance/trust claims, incomplete markers, widened product scope, stale unpaginated examples, and accidental secrets.

- [ ] **Step 4: Commit documentation**

  Commit `docs: document Slice 3 hardening`.

### Task 7: Full verification, independent review, and PR #2 delivery

**Files:**

- Modify: only files required by reproduced Critical/Important independent-review findings.

**Interfaces:**

- Independent reviewer compares base `464dafe92ead31899b626d78639ccfdabe7d7694` to final hardening `HEAD`, classifies Critical/Important/Minor, and performs no writes.
- PR #2 stays open and unmerged, changes from draft to ready only after local and GitHub checks are successful and the head is stable.

- [ ] **Step 1: Run the complete local sequence**

  Run `pnpm install`; `docker compose config`; `docker compose up -d`; `pnpm db:migrate`; `pnpm db:seed`; `pnpm db:seed:verify`; `pnpm lint`; `pnpm typecheck`; `pnpm test`; `pnpm test:e2e`; `pnpm build`; `pnpm format:check`; `git diff --check origin/main...HEAD`.

- [ ] **Step 2: Run release audits**

  Scan without printing values for secret patterns, forbidden generated/binary artifacts, `.env` files other than `.env.example`, source PDF/DOCX changes, destructive migration statements, and changed pre-hardening migration hashes.

- [ ] **Step 3: Dispatch the read-only complete-diff reviewer**

  Require file/line evidence and zero unresolved Critical/Important findings. Verify each finding locally; fix valid Critical/Important findings with a red test and rerun focused plus full verification. Re-dispatch if the head changes materially.

- [ ] **Step 4: Commit any reviewed fixes and push normally**

  Inspect the exact staged diff, commit logical fixes, and run `git push origin feature/listing-review-and-publication` without force.

- [ ] **Step 5: Update the existing PR and wait for CI**

  Update PR #2 description with snapshot, constraints/migration, pagination, decomposition, exact test/migration results, independent review, seller denial, and scope exclusions. Wait until all status checks on the pushed head succeed.

- [ ] **Step 6: Mark PR #2 ready and verify final state**

  Run `gh pr ready 2 --repo MaruflRana/KroyBikroy`, then verify state `OPEN`, draft false, base `main`, mergeable `MERGEABLE`, merge state `CLEAN`, successful checks, stable head, and no merge.

## Plan self-review

- Every requested hardening objective has a red test, focused implementation boundary, and named verification command.
- The public DTO is mapped from `ListingSearchDocument`; user-created documents require the exact approval tuple, while seeded documents remain compatible.
- Composite keys cover case/submission, decision/case/submission/listing, result/listing, and publication binding; deletion stays restrictive for immutable history.
- Cursor context includes the normalized status filter and stable `(createdAt, id)` keyset; authorization precedes validation/query execution.
- Decomposition is limited to snapshot resolution, cursor/query logic, and queue rendering. Large unrelated posting/review flows are deliberately not reorganized.
- The plan adds no later-slice product feature, dependency, trust claim, new PR, merge, rebase, or force-push.
