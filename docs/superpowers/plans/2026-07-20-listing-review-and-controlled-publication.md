# KroyBikroy Listing Review and Controlled Publication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the complete seller submission, operations review, revision/resubmission, rejection, approval, asynchronous projection, and public visibility path without enabling seller publication or later-slice features.

**Architecture:** Add a focused relational listing-review aggregate bound to immutable `SUBMISSION` versions, a dedicated operational-role boundary, and governed reason definitions. Keep seller listing state separate from review-case state; approval commits authoritative `PUBLISHED` state and a versioned outbox event, while the fenced worker creates the public-safe projection from the exact reviewed snapshot and public routes remain hidden until that projection exists.

**Tech Stack:** pnpm monorepo, TypeScript 6, NestJS, Next.js App Router, Prisma 6/PostgreSQL, Redis/BullMQ runtime, Vitest/Supertest, Playwright.

## Global Constraints

- Baseline is `464dafe92ead31899b626d78639ccfdabe7d7694` on `main`; implementation branch is `feature/listing-review-and-publication`.
- Preserve the G5 -> G4 -> G3 -> G2 -> G1 authority order and extend the current platform without redesign.
- Sellers never publish directly; reviewers never mutate listing content; decisions bind to the exact immutable submitted version.
- Preserve stable public DTOs, error envelopes, account/session security, Origin/CSRF checks, optimistic concurrency, actor-scoped idempotency, append-only audit, transactional outbox, deterministic seed behavior, and the eight seeded public listings.
- Keep `DRAFT`, `SUBMITTED`, `IN_REVIEW`, `NEEDS_REVISION`, and `REJECTED` absent from public search/detail.
- Use only synthetic demonstration data; store no passwords, OTPs, raw session tokens, real phones, real identities, documents, exact addresses, or coordinates.
- Do not implement verification, evidence/media upload, messaging, payments, appeals, property-specific expansion, trust badges, or policy-admin screens.
- Add migrations only; do not edit any migration already on `main` or any binary in `docs/source`.
- Follow red-green-refactor for every production behavior and retain all 123 inherited tests.
- Do not merge the pull request and never force-push.

---

## Repository map for this slice

- `packages/domain/src/listing-review.ts` owns pure state transitions, decision validation, and reviewer-conflict rules.
- `packages/contracts/src/listing-review.ts` owns Prisma-free seller/reviewer DTOs and operation input/output shapes.
- `prisma/schema.prisma`, `prisma/migrations/20260720123000_listing_review_and_publication/migration.sql`, and `prisma/migrations/20260720143000_backfill_submitted_review_cases/migration.sql` own additive persistence and the current-main `SUBMITTED` backfill.
- `prisma/review-seed-data.ts` owns governed reason and operational account fixtures; `prisma/seed.ts` invokes additive upserts.
- `apps/api/src/reviews/` owns operations authorization, reason lookup, review mapping, review commands, and controllers.
- `apps/api/src/drafts/listing-draft.mapper.ts` owns the expanded seller listing mapper; `apps/api/src/submissions/submission-cycle.ts` owns immutable submission-version, case, audit, outbox, and projection-cleanup writes.
- The existing draft controller retains `/submit` and `/resubmit`; the draft service owns their bounded authority, concurrency, idempotency, and transaction orchestration alongside revision edits.
- `apps/worker/src/listing-publication.projection.ts` owns exact-snapshot projection validation and mapping; `outbox.processor.ts` retains claim/lease/fencing and applies projection creation/removal.
- `apps/web/src/components/operations-shell.tsx` and `operations-review-clients.tsx` own the operations shell, queue, case, and decision form.
- `apps/web/src/components/seller-review-status.tsx` owns seller status/history presentation; `posting-clients.tsx` integrates the permitted edit/preview/resubmit actions.
- `apps/api/test/listing-review-api.test.ts`, `apps/api/test/listing-submission-review.test.ts`, `apps/worker/src/listing-publication.projection.test.ts`, and `apps/web/e2e/listing-review-publication.spec.ts` own focused Slice 3 acceptance coverage.

Slice 3.1 hardening adds an exact persisted publication tuple, composite database constraints, and snapshot-complete projections. It isolates `publication-snapshot.resolver.ts`, `review-queue-cursor.ts`, `review-queue.service.ts`, and the operations queue/table/pagination components. Review queue traversal is keyset-based in `createdAt DESC, id DESC` order with a filter-bound opaque cursor, default limit 25, and maximum limit 100. This amendment does not change the original product scope or exclusions.

### Task 1: Pure review domain and transport contracts

**Files:**

- Create: `packages/domain/src/listing-review.ts`
- Create: `packages/domain/src/listing-review.test.ts`
- Modify: `packages/domain/src/listing.ts`
- Modify: `packages/domain/src/index.ts`
- Create: `packages/contracts/src/listing-review.ts`
- Modify: `packages/contracts/src/marketplace.ts`
- Modify: `packages/contracts/src/index.ts`

**Interfaces:**

- Produce `ListingReviewCaseStatus`, `ListingReviewDecisionType`, `assertListingReviewTransition(from, to)`, `assertReviewCaseTransition(from, to)`, `validateReviewDecision(reason, input)`, and `isReviewerEligible(input)`.
- Produce `SellerListingDto`, `SellerReviewHistoryDto`, `ListingReviewQueueDto`, `ListingReviewCaseDto`, `ListingReviewDecisionDto`, and `PublicationProcessingState` with no Prisma imports.

- [ ] **Step 1: Write failing pure domain tests**

  Add named tests for seller direct-publication denial, allowed seller/reviewer transitions, exact decision outcome matching, inactive reason denial, required internal note, self-review denial, and organization-membership denial.

- [ ] **Step 2: Verify the red state**

  Run `pnpm exec vitest run packages/domain/src/listing-review.test.ts` and confirm failure because `listing-review.js` exports do not exist.

- [ ] **Step 3: Implement the minimal pure domain functions and DTO unions**

  Encode only the transitions and outcomes in the design; do not add verification/moderation states. Add `NEEDS_REVISION` to private listing status unions while keeping `PublicListingDto.status` fixed to `PUBLISHED`.

- [ ] **Step 4: Verify green and inherited domain behavior**

  Run `pnpm exec vitest run packages/domain/src/listing-review.test.ts packages/domain/src/marketplace.test.ts packages/domain/src/listing-draft.test.ts` and require zero failures.

### Task 2: Additive review schema and migration

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260720123000_listing_review_and_publication/migration.sql`
- Modify: `prisma/schema.test.ts`

**Interfaces:**

- Produce Prisma enums `OperationalRole`, `OperationalRoleAssignmentStatus`, `ListingReviewCaseStatus`, `ListingReviewDecisionType`, `ReviewReasonOutcome`.
- Produce models `OperationalRoleAssignment`, `ListingReviewReasonDefinition`, `ListingReviewCase`, and `ListingReviewDecision` with unique submission version, case cycle, decision case, and reason version constraints.
- Extend `ListingStatus` with `NEEDS_REVISION` and `ListingVersionKind` with `REVISION_SAVE`, `REVIEW_APPROVAL`, and `REVIEW_REJECTION`.

- [ ] **Step 1: Write failing schema tests**

  Assert additive enum values, dedicated operational assignment, exact submission-version foreign keys, unique submission/cycle/decision constraints, case optimistic version, governed bilingual reason fields, indexes, and absence of review fields on normal account paths.

- [ ] **Step 2: Verify the red state**

  Run `pnpm exec vitest run prisma/schema.test.ts` and confirm the new model/constraint assertions fail.

- [ ] **Step 3: Update Prisma schema and write one additive SQL migration**

  Add enum values with `ALTER TYPE ... ADD VALUE`, create only new tables/indexes/foreign keys, and add optional relations to existing models without dropping or rewriting data. Use `ON DELETE RESTRICT` for immutable review references and `SET NULL` only for non-authoritative assignment convenience links where history remains explicit.

- [ ] **Step 4: Generate the Prisma client and verify schema**

  Run `pnpm db:generate` then `pnpm exec vitest run prisma/schema.test.ts`; require zero failures and inspect the migration for no `DROP TABLE`, `DROP COLUMN`, or `DROP INDEX`.

### Task 3: Governed reasons, operational accounts, and seed preservation

**Files:**

- Create: `prisma/review-seed-data.ts`
- Modify: `prisma/seed.ts`
- Modify: `prisma/seed-data.test.ts`
- Modify: `scripts/verify-seed-preserves-data.ts`

**Interfaces:**

- Export `reviewReasonSeeds`, `operationalAccountSeeds`, and `operationalRoleAssignmentSeeds` as deterministic constants.
- Seed the four revision reasons, four rejection reasons, and `REVIEW_CHECKLIST_COMPLETED`, all version 1 and bilingual.
- Seed credential-free synthetic reviewer/lead accounts and phone identities plus active dedicated assignments; store no OTP, password, session, or token.

- [ ] **Step 1: Write failing seed-data tests**

  Assert exact codes/outcomes, bilingual non-empty notices, internal-note policy, unique `(code, version)`, two required operational roles, synthetic account classification, and no credential-shaped fixture keys.

- [ ] **Step 2: Verify the red state**

  Run `pnpm exec vitest run prisma/seed-data.test.ts` and confirm failures for missing review fixtures.

- [ ] **Step 3: Add deterministic additive upserts**

  Keep existing listing/category/account upserts intact. Upsert only fixtures by stable IDs, never delete review or listing data, never overwrite completed cases/decisions, and report the expanded synthetic counts honestly.

- [ ] **Step 4: Extend the preservation sentinel**

  Create unrelated sentinel assignment/reason/listing history before importing seed, then assert it and immutable pinned schemas remain unchanged; clean up only the explicit sentinel IDs in `finally`.

- [ ] **Step 5: Verify seed tests**

  Run `pnpm exec vitest run prisma/seed-data.test.ts` and require zero failures.

### Task 4: Seller submission, case creation, revision saves, and resubmission

**Files:**

- Create: `apps/api/src/drafts/listing-draft.mapper.ts`
- Modify: `apps/api/src/drafts/listing-drafts.service.ts`
- Modify: `apps/api/src/drafts/listing-drafts.controller.ts`
- Create: `apps/api/src/submissions/submission-cycle.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/test/listing-drafts-api.test.ts`
- Create: `apps/api/test/listing-submission-review.test.ts`

**Interfaces:**

- `ListingDraftsService.submit(...)` and `resubmit(...)` return `SellerListingDto` through one bounded transactional command.
- `createSubmissionReviewCycle(transaction, input)` creates one `SUBMISSION` version and one `QUEUED` case in the same transaction.
- Expanded mapper returns owner-visible states, permitted action, publication processing state, and no internal review fields.

- [ ] **Step 1: Write failing API tests for initial case creation**

  Prove submission creates exactly one case for the exact new `SUBMISSION` version, writes safe audits/idempotency/version-scoped outbox, returns the same result on replay, rejects changed payload for the same key, and has no projection.

- [ ] **Step 2: Verify the initial red state**

  Run `pnpm exec vitest run apps/api/test/listing-submission-review.test.ts -t "submission creates exactly one review case"` and confirm failure because the case is absent.

- [ ] **Step 3: Extract seller mapping and implement transactional case creation**

  Move mapping/snapshot and cycle-write helpers out of the oversized service, then preserve all existing API paths/results while adding case/version/cycle/audit/outbox/idempotency writes atomically.

- [ ] **Step 4: Write failing revision/resubmission tests**

  Prove `NEEDS_REVISION` is owner-editable, saves append `REVISION_SAVE`, nonowners are concealed, stale listing versions return 409, preview reads persisted revision, resubmission creates a new immutable submission and incremented cycle, and the old case/decision remain unchanged.

- [ ] **Step 5: Implement minimal revision/resubmission behavior**

  Permit updates only for `DRAFT` and `NEEDS_REVISION`, choose `DRAFT_SAVE` versus `REVISION_SAVE`, expose explicit `/resubmit`, and prohibit resubmission from every other state.

- [ ] **Step 6: Verify seller command green state and regressions**

  Run `pnpm exec vitest run apps/api/test/listing-submission-review.test.ts apps/api/test/listing-drafts-api.test.ts` and require zero failures.

### Task 5: Operational authorization, queue, claim, release, and start

**Files:**

- Create: `apps/api/src/reviews/review-authorization.policy.ts`
- Create: `apps/api/src/reviews/review-dto.mapper.ts`
- Create: `apps/api/src/reviews/listing-reviews.service.ts`
- Create: `apps/api/src/reviews/listing-reviews.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/listing-review-api.test.ts`

**Interfaces:**

- `ReviewAuthorizationPolicy.requireActiveRole(transaction, userId)` returns the effective active role or stable role denial.
- `ReviewAuthorizationPolicy.assertEligible(transaction, userId, listing)` denies individual self-review and any organization membership conflict.
- `ListingReviewsService.queue/detail/claim/release/start` returns Prisma-free review DTOs.

- [ ] **Step 1: Write failing role and queue tests**

  Cover normal-user denial, revoked assignment denial, immediate revocation, role display, queue status filters, private-object concealment, and no role writes through public/account APIs.

- [ ] **Step 2: Write failing claim/assignment tests**

  Cover individual self-review, organization membership conflict, two concurrent reviewers claiming one case, same-reviewer idempotent claim, other-reviewer conflict, only-assigned start, released reviewer denial, stale case version, and atomic `SUBMITTED -> IN_REVIEW` start.

- [ ] **Step 3: Verify the red state**

  Run `pnpm exec vitest run apps/api/test/listing-review-api.test.ts -t "claim|revoked|self-review|start"` and confirm the operations endpoints are missing.

- [ ] **Step 4: Implement focused authorization and state services**

  Resolve active roles inside every transaction, use compare-and-swap predicates on status/version/assignment, derive responses through the mapper, append safe access/claim/release/start audits, and store actor-scoped idempotency results.

- [ ] **Step 5: Verify claim/start green state**

  Run the same focused command and require zero failures, then run the full `listing-review-api.test.ts` file.

### Task 6: Governed revision, rejection, and approval decisions

**Files:**

- Create: `apps/api/src/reviews/listing-review-decision.service.ts`
- Modify: `apps/api/src/reviews/listing-reviews.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/test/listing-review-api.test.ts`

**Interfaces:**

- `ListingReviewDecisionService.decide(userId, caseId, key, input)` accepts only `expectedCaseVersion`, `reviewedSubmissionVersionId`, `decisionType`, `reasonCode`, and `internalNote`.
- `ListingReviewDecisionService` keeps approval in the same decision transaction, changes authoritative state, and writes `listing.published.v1` without touching `ListingSearchDocument`.

- [ ] **Step 1: Write failing decision-validation tests**

  Cover reason/outcome mismatch, inactive reasons, arbitrary public wording rejection through additional-property validation, required note, exact submission mismatch, stale case version, active assigned reviewer checks, and seller/internal-note privacy.

- [ ] **Step 2: Verify the red state**

  Run `pnpm exec vitest run apps/api/test/listing-review-api.test.ts -t "decision|reason|internal note|submission version"` and confirm expected failures.

- [ ] **Step 3: Implement revision and rejection transactions**

  Record one append-only decision; transition case/listing; copy governed notices; append `REVIEW_REJECTION` only for rejection; remove stale projection; write safe audits, outbox, and idempotency; never return the restricted note to sellers.

- [ ] **Step 4: Write failing approval atomicity tests**

  Prove approval is the only user-created publication path, category/location/role/assignment/conflict checks run inside the transaction, exact submission binding is enforced, listing timestamps and `REVIEW_APPROVAL` version are written, one decision/outbox/idempotency result exists, and no projection is created synchronously.

- [ ] **Step 5: Implement the minimal approval transaction**

  Use one compare-and-swap transaction with unique-decision protection and version-scoped outbox aggregate ID. Derive the approval user notice from `REVIEW_CHECKLIST_COMPLETED`; add no trust label.

- [ ] **Step 6: Verify all decision/approval tests**

  Run `pnpm exec vitest run apps/api/test/listing-review-api.test.ts` and require zero failures.

### Task 7: Fenced public projection and visibility gate

**Files:**

- Create: `apps/worker/src/listing-publication.projection.ts`
- Create: `apps/worker/src/listing-publication.projection.test.ts`
- Modify: `apps/worker/src/outbox.processor.ts`
- Modify: `apps/worker/src/outbox.processor.test.ts`
- Modify: `apps/worker/src/search-projection.processor.ts`
- Modify: `apps/api/src/search/search.service.ts`
- Modify: `apps/api/src/listings/listings.service.ts`
- Modify: `apps/api/src/listings/public-listing.mapper.ts`
- Modify: `apps/api/test/public-marketplace.spec.ts`
- Modify: `apps/api/test/listing-review-api.test.ts`

**Interfaces:**

- `OutboxProcessor` handles `listing.published.v1` and non-public cleanup with attempt-count fencing.
- `projectionFromReviewedSnapshot(snapshot, context)` returns only `ListingSearchDocument` allowlisted fields.

- [ ] **Step 1: Write failing worker tests**

  Cover exact reviewed-snapshot binding, active source checks, no private/review fields, idempotent upsert, duplicate event safety, stale lease recovery, retry state, and stale projection removal for all non-public states.

- [ ] **Step 2: Verify worker red state**

  Run `pnpm exec vitest run apps/worker/src/listing-publication.projection.test.ts` and confirm the projection builder is missing.

- [ ] **Step 3: Implement projection processing**

  Reuse the existing outbox claim/fencing loop, route legacy submission cleanup and versioned publication events explicitly, load the approved decision/case/submission snapshot, validate every field, upsert one document, append projection audit, and finish only with the matching attempt count.

- [ ] **Step 4: Write failing public visibility tests**

  Assert `PUBLISHED` without projection is absent from search and detail, projection completion enables both, all non-public states remain absent, and reviewer/reason/case/internal-note/private-owner fields never appear.

- [ ] **Step 5: Gate public detail on the current projection and verify green**

  Require an active matching search document in detail queries and retain the existing public DTO. Run `pnpm exec vitest run apps/worker/src/listing-publication.projection.test.ts apps/worker/src/outbox.processor.test.ts apps/api/test/public-marketplace.spec.ts apps/api/test/listing-review-api.test.ts`.

### Task 8: OpenAPI and stable error-contract coverage

**Files:**

- Modify: `apps/api/src/common/openapi.schemas.ts`
- Modify: `apps/api/src/reviews/listing-reviews.controller.ts`
- Modify: `apps/api/src/drafts/listing-drafts.controller.ts`
- Modify: `apps/api/test/private-openapi.test.ts`

**Interfaces:**

- Export schemas for queue, case, decision, seller listing, and seller history, each with `additionalProperties: false` at sensitive boundaries.
- Every operation documents 400/401/403/404/409 as applicable with the existing `apiErrorEnvelopeSchema`.

- [ ] **Step 1: Write failing OpenAPI tests**

  Assert all seller/operations paths, idempotency/origin/CSRF headers, exact expected-version fields, response schemas, stable errors, and absence of internal/private properties.

- [ ] **Step 2: Verify the red state**

  Run `pnpm exec vitest run apps/api/test/private-openapi.test.ts` and confirm missing Slice 3 paths/schemas.

- [ ] **Step 3: Implement complete OpenAPI annotations and schemas**

  Keep controllers transport-only and Prisma-free; reject unknown mutation fields in services even when OpenAPI already declares them invalid.

- [ ] **Step 4: Verify green**

  Run `pnpm exec vitest run apps/api/test/private-openapi.test.ts apps/api/src/common/api-exception.filter.test.ts`.

### Task 9: Seller and desktop-first operations interfaces

**Files:**

- Create: `apps/web/src/components/operations-shell.tsx`
- Create: `apps/web/src/components/operations-review-clients.tsx`
- Create: `apps/web/src/components/seller-review-status.tsx`
- Modify: `apps/web/src/components/posting-clients.tsx`
- Modify: `apps/web/src/lib/private-copy.ts`
- Create: `apps/web/src/lib/listing-status-route.ts`
- Create: `apps/web/src/app/ops/page.tsx`
- Create: `apps/web/src/app/ops/listing-reviews/page.tsx`
- Create: `apps/web/src/app/ops/listing-reviews/[caseId]/page.tsx`
- Modify: `apps/web/src/app/seller/page.tsx`
- Modify: `apps/web/src/app/seller/listings/page.tsx`
- Modify: `apps/web/src/app/seller/listings/[id]/page.tsx`
- Modify: `apps/web/src/app/post/[draftId]/page.tsx`
- Modify: `apps/web/src/app/post/[draftId]/preview/page.tsx`
- Modify: `apps/web/src/app/post/[draftId]/submitted/page.tsx`
- Modify: `apps/web/src/app/globals.css`

**Interfaces:**

- Operations components consume only operations DTOs and expose no listing-field inputs.
- Seller components consume only seller listing/history DTOs and never render internal notes/reviewer identity.

- [ ] **Step 1: Add component-facing tests where pure helpers are introduced**

  Test localized status/action mapping, publication processing mapping, and mobile write-control gating before rendering components.

- [ ] **Step 2: Implement the distinct operations shell and queue**

  Show demonstration label, active role, filters, dense desktop table/cards, keyboard focus, safe unauthorized state, and no seller controls.

- [ ] **Step 3: Implement immutable case and governed decision form**

  Render exact submitted snapshot/history; claim/start; reason selection; bilingual notice preview; restricted note; explicit confirmation; and no editable listing fields. At the mobile breakpoint replace mutation controls with a read-only notice.

- [ ] **Step 4: Implement seller status/history and revision actions**

  Show all six Slice 3 statuses, cycles/notices, edit/preview/resubmit only for `NEEDS_REVISION`, rejection plus unavailable appeal, approval preparation state, and public link only after projection completion.

- [ ] **Step 5: Run focused web type and unit checks**

  Run `pnpm --filter @kroybikroy/web typecheck` and the relevant Vitest helper files; require zero failures.

### Task 10: Browser journeys and security regression

**Files:**

- Create: `apps/web/e2e/listing-review-publication.spec.ts`
- Modify: `apps/web/e2e/account-posting.spec.ts`
- Modify: `playwright.config.ts`

**Interfaces:**

- Playwright uses local-only `ACCEPTANCE_OTP_CODE`, synthetic reviewer/lead phone identities, exact accessible names, `workers: 1`, and API+worker+web dev servers.

- [ ] **Step 1: Write revision Scenario A first and verify red**

  Seller signs in/submits; reviewer signs in/claims/starts/requests revision; seller sees governed reason, edits, persists, previews, resubmits; cycle 2 appears.

- [ ] **Step 2: Implement only missing UI/API wiring and verify Scenario A green**

  Run `pnpm exec playwright test apps/web/e2e/listing-review-publication.spec.ts --project=desktop-chromium -g "revision"`.

- [ ] **Step 3: Add approval Scenario B and rejection Scenario C red-green cycles**

  Approval waits for worker projection, then asserts seller `Published`, public search, and public detail. Rejection uses a separate listing and asserts governed notice plus public absence.

- [ ] **Step 4: Add security/mobile Scenario D red-green cycle**

  Cover seller ops denial, reviewer self-review denial, mobile seller status/revision flow, Bangla critical text, and mobile operations case with no enabled decision controls.

- [ ] **Step 5: Run the focused Slice 3 browser file**

  Run `pnpm exec playwright test apps/web/e2e/listing-review-publication.spec.ts` and require all intended desktop/mobile cases to pass with only documented project-specific skips.

### Task 11: Documentation, migrations, full verification, independent review, and PR

**Files:**

- Create: `docs/adr/0003-listing-review-and-controlled-publication.md`
- Modify: `README.md`
- Modify: `.env.example` only if a new non-secret acceptance setting is actually required
- Modify: any focused test/source files needed to fix verified Critical/Important findings

**Interfaces:**

- ADR records explicit cases, exact-version binding, operational role separation, governed reasons, assignment/conflict rules, controlled publication, and asynchronous projection.
- README records routes, synthetic operations accounts, state machines, reason behavior, worker/public visibility gap, exact PowerShell setup, and exclusions.

- [ ] **Step 1: Write documentation and self-review it**

  Scan for incomplete markers, unsupported trust claims, stale Slice 2 wording, secret values, and contradictions with the design.

- [ ] **Step 2: Run all focused required tests independently**

  Execute named Vitest/Playwright filters for self-review denial, revoked reviewer, concurrent claim, exact submission binding, stale case version, governed reason/outcome, revision preservation/new cycle, approval atomicity, seller direct-publication denial, outbox retry/idempotency, projection privacy, published visibility, and non-public absence.

- [ ] **Step 3: Verify clean and current-main upgrade migrations**

  Use isolated temporary PostgreSQL databases: deploy all migrations from zero and seed/verify; separately deploy an archived `origin/main` migration set, insert preservation sentinels, deploy the feature migration set, seed, and verify the eight public listings, three prior accounts, organization, drafts/history/audit/outbox sentinels, and new additive fixtures.

- [ ] **Step 4: Run the required full command sequence**

  Run, in order: `pnpm install`; `docker compose config`; `docker compose up -d`; `pnpm db:migrate`; `pnpm db:seed`; `pnpm db:seed:verify`; `pnpm lint`; `pnpm typecheck`; `pnpm test`; `pnpm test:e2e`; `pnpm build`; `pnpm format:check`; `git diff --check origin/main...HEAD`. Stop and diagnose any failure before proceeding.

- [ ] **Step 5: Commit logical implementation boundaries**

  Create the requested logical commits for design/plan, review domain/roles, revision workflow, publication/projection, interfaces, journeys/tests, and final documentation. Do not rewrite already-published history and do not force-push.

- [ ] **Step 6: Dispatch an independent read-only review subagent**

  Give the reviewer `origin/main`, current `HEAD`, this plan/design, and the full prompt. Require strengths plus Critical/Important/Minor findings with file/line evidence. Independently inspect the diff and verify every finding before acting.

- [ ] **Step 7: Fix all verified Critical and Important findings with regression tests**

  For each verified issue, reproduce with a failing test, implement the root-cause fix, rerun focused tests, and rerun the complete verification sequence.

- [ ] **Step 8: Audit release artifacts**

  Review `git diff --name-status origin/main...HEAD`, staged diff, new migration SQL, `.env*`, binary/generated files, `docs/source`, secrets/OTP/token patterns, private DTO/log fields, and already-merged migration hashes. Block delivery on any real secret, forbidden binary, source-lock change, or destructive migration.

- [ ] **Step 9: Push and create the unmerged pull request**

  Run `git push -u origin feature/listing-review-and-publication`, create PR title `feat: add listing review and controlled publication`, include every required scope/security/test/migration/rollback/exclusion section, verify the remote PR targets `main`, and do not merge.

- [ ] **Step 10: Inspect CI and report exact evidence**

  Use `gh pr checks`/`gh run view` to report current status. If CI fails, diagnose with the CI-fix workflow, add regression coverage for code defects, reverify locally, push a normal follow-up commit, and wait for the rerun.

## Plan self-review

- Every prompt section A through V maps to a named task or global constraint.
- New review behavior is placed in focused files instead of the oversized draft service or posting component.
- Initial submission, resubmission, review decisions, approval, and projection each have explicit transaction/idempotency/concurrency tests.
- The projection gap is honest: listing state can be `PUBLISHED` while seller processing state remains preparing, and public detail/search are gated until the projection matches.
- Review reason, reviewer, case, audit, idempotency, outbox, owner, membership, session, phone, and internal-note data are absent from public contracts.
- The plan has no incomplete implementation step, appeal path, verification/evidence feature, fake upload, messaging/payment path, or property-specific expansion.
- Delivery ends with an open, unmerged PR and verified CI status.
