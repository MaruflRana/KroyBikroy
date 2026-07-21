# KroyBikroy Interactions, Saved Listings, and Requirements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the authenticated save -> request -> seller lead -> private conversation -> response -> notification journey plus private or matching-seller requirements, without exposing contact data or starting another slice.

**Architecture:** Extend the TypeScript modular monolith with focused relational saved, interaction, requirement, seller-lead, and notification modules. Bind user-created requests to Slice 3's immutable publication tuple, derive organisation authority at request time, use signed keyset cursors for private feeds, and deliver only in-app notifications through the transactional outbox and fenced worker.

**Tech Stack:** pnpm 11 monorepo, TypeScript 6, NestJS, Next.js App Router, Prisma 6/PostgreSQL, Redis/BullMQ, Vitest/Supertest, Playwright.

## Global constraints

- Baseline is `6553b843038cad337a6e8959f0e82e3efb3bb9bc`; branch is `feature/interactions-saved-requirements`.
- Preserve G5 -> G4 -> G3 -> G2 -> G1 authority, Slice 3 publication bindings, public DTOs, session/CSRF/origin security, idempotency, audit, outbox, and demonstration labeling.
- All mutations are server-authorised; organisation access is rechecked against active `OWNER`/`POSTER` membership on every request.
- Reject own-listing saves and requests; never reveal phone, email, exact address, coordinates, reviewer data, evidence, sessions, OTPs, or message bodies outside authorised message DTOs.
- Message bodies never enter logs, audits, analytics, outbox payloads, or notification metadata.
- PostgreSQL is authoritative; BullMQ is retryable transport only; only `IN_APP` notification delivery is active.
- Use additive migrations; do not edit merged migrations or source binaries.
- Use TDD for behavior changes and retain the inherited 206-test baseline.
- Do not implement media, evidence, verification, moderation, payments, external notifications, job applications, rental handover/return, property confirmation, or public requirement routes.
- Do not force-push, mark the PR ready, merge it, or delete old local branches.

---

## Repository map

- `packages/domain/src/interactions.ts` owns policy, request/requirement transition matrices, plain-text/time/budget validation, and permitted-action helpers.
- `packages/contracts/src/interactions.ts` owns all Prisma-free Slice 4 DTOs and command types.
- `prisma/schema.prisma` and `prisma/migrations/20260721030000_marketplace_interactions/migration.sql` own persistence, checks, restrictive history references, and separate seeded-seller compatibility context.
- `prisma/interaction-seed-data.ts` owns deterministic policies and synthetic interaction fixtures; `prisma/seed.ts` applies additive upserts.
- `apps/api/src/interactions/` owns publication-context resolution, live seller authority, signed cursors, request lifecycle, and conversations.
- `apps/api/src/saved/`, `requirements/`, `seller/`, and `notifications/` own their bounded controllers/services and narrow selects.
- `apps/worker/src/notification-delivery.ts` and `requirement-expiry.ts` own idempotent worker behavior; `outbox.processor.ts` retains lease/fencing.
- `apps/web/src/components/*-client.tsx` owns focused interactive surfaces; App Router pages only compose shells and clients.
- `apps/api/test/interactions-api.test.ts`, worker tests, schema/seed tests, and `apps/web/e2e/marketplace-interactions.spec.ts` own acceptance evidence.

### Task 1: Pure interaction domain and transport contracts

**Files:**

- Create: `packages/domain/src/interactions.test.ts`
- Create: `packages/domain/src/interactions.ts`
- Modify: `packages/domain/src/index.ts`
- Create: `packages/contracts/src/interactions.test.ts`
- Create: `packages/contracts/src/interactions.ts`
- Modify: `packages/contracts/src/index.ts`

**Interfaces:** produce `InteractionRequestType`, request/requirement states, `allowedRequestTransitions`, `allowedRequirementTransitions`, `validateMessageBody`, `validateRequestTime`, `validateRequirementInput`, and all saved/request/conversation/requirement/lead/notification DTOs.

- [ ] Write tests for every allowed/denied transition, trim/empty/2,000-character message behavior, requested-time ordering, bilingual description rule, budget ordering, 90-day expiry cap, private default, and public-enum label separation.
- [ ] Run `pnpm exec vitest run packages/domain/src/interactions.test.ts packages/contracts/src/interactions.test.ts` and confirm expected missing-module failures.
- [ ] Implement only the tested unions, pure validators, transition maps, permitted actions, and Prisma-free DTOs; export them from both package indexes.
- [ ] Rerun the focused command and require zero failures.

### Task 2: Additive interaction schema and migration

**Files:**

- Modify: `prisma/schema.test.ts`
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260721030000_marketplace_interactions/migration.sql`

**Interfaces:** produce `SavedListing`, `CategoryInteractionPolicy`, `InteractionRequest`, `InteractionRequestTransition`, `Conversation`, `ConversationParty`, `ConversationMessage`, `ConversationReadState`, `RequirementPost`, `NotificationIntent`, `NotificationInboxItem`, and `NotificationDeliveryAttempt` plus typed enums.

- [ ] Add failing schema tests for saved uniqueness, request seller XOR, seeded/user publication binding checks, one conversation/request, party XOR, message sequence uniqueness, immutable transition indexes, requirement budget/owner checks, notification event/recipient uniqueness, and restrictive foreign keys.
- [ ] Run `pnpm exec vitest run prisma/schema.test.ts` and confirm the named assertions fail.
- [x] Extend the Prisma schema and write one additive SQL migration. Add separate seller context for the eight seeded listings without changing their established ownership or public projection fields. Use `ON DELETE RESTRICT` for requests, transitions, messages, and notification evidence.
- [ ] Run `pnpm db:generate`, rerun the schema tests, and scan the new SQL with `Select-String` for `DROP TABLE|DROP COLUMN|DROP INDEX`; require no matches.

### Task 3: Deterministic policies and demonstration fixtures

**Files:**

- Create: `prisma/interaction-seed-data.ts`
- Modify: `prisma/seed-data.test.ts`
- Modify: `prisma/seed.ts`
- Modify: `scripts/verify-seed-preserves-data.ts`

**Interfaces:** export category-version policy seeds and stable IDs for buyer, individual seller, organisation seller, saved record, request, conversation/messages, private/shared requirements, and notifications.

- [ ] Write failing seed tests for the exact policy matrix, unique fixture IDs, safe demonstration labels, no reusable auth secret keys, and no real/private fixture content.
- [ ] Implement additive policy/account/phone/owner/interaction upserts. Keep acceptance OTP environment-configured and never seed a code, session, or token.
- [ ] Extend preservation sentinels to prove seed reruns do not rewrite unrelated saved/request/message/requirement/notification rows or pinned category/publication records.
- [ ] Run `pnpm exec vitest run prisma/seed-data.test.ts` and require zero failures.

### Task 4: Shared publication, authority, idempotency, rate, and cursor helpers

**Files:**

- Create: `apps/api/src/interactions/public-interaction-context.ts`
- Create: `apps/api/src/interactions/seller-authority.policy.ts`
- Create: `apps/api/src/interactions/private-cursor.test.ts`
- Create: `apps/api/src/interactions/private-cursor.ts`
- Create: `apps/api/src/interactions/interaction-command.ts`
- Modify: `packages/config/src/config.test.ts`
- Modify: `packages/config/src/index.ts`
- Modify: `.env.example`

**Interfaces:** `resolveCurrentInteractionContext(tx, listingId)`, `requireSellerAuthority(tx, userId, ownerContext)`, signed `encodePrivateCursor/decodePrivateCursor`, actor-scoped idempotency lookup/store, and transaction-scoped request/message rate checks.

- [ ] Write failing cursor tests for round trip, signature tampering, filter binding, version rejection, and limit bounds; write focused authority/context API tests for current publication tuple, seeded compatibility, inactive membership, and no private selects.
- [ ] Add an interaction cursor secret with a development/test fallback and production requirement; implement HMAC-SHA256 versioned cursor signatures.
- [ ] Implement exact public projection validation by extracting/reusing Slice 3 readiness logic, live individual/organisation seller checks, idempotency helpers using existing `IdempotencyRecord`, and advisory-lock-protected row-count rate checks.
- [ ] Run the focused cursor/config tests and the publication-readiness regression tests.

### Task 5: Saved listings API and authenticated saved state

**Files:**

- Create: `apps/api/src/saved/saved-listings.controller.ts`
- Create: `apps/api/src/saved/saved-listings.service.ts`
- Modify: `apps/api/src/app.module.ts`
- Create/Modify: `apps/api/test/interactions-api.test.ts`

**Interfaces:** implement `GET /saved-listings`, `GET /saved-listings/status`, `PUT /saved-listings/:listingId`, and `DELETE /saved-listings/:listingId`.

- [ ] Write failing integration tests for idempotent save/remove, cross-user scope, own individual/organisation rejection, non-public rejection, across-session persistence, bounded batch status, and unavailable tombstone with no private listing fields.
- [ ] Verify red with `pnpm exec vitest run apps/api/test/interactions-api.test.ts -t "saved"`.
- [ ] Implement session/CSRF-protected mutations, owner checks, current-public validation, narrow selects, audit events, and tombstone mapping.
- [ ] Rerun the saved tests and inherited public search/detail tests.

### Task 6: Request creation, lifecycle, and seller leads

**Files:**

- Create: `apps/api/src/interactions/interaction-requests.controller.ts`
- Create: `apps/api/src/interactions/interaction-requests.service.ts`
- Create: `apps/api/src/seller/seller-leads.controller.ts`
- Create: `apps/api/src/seller/seller-leads.service.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/test/interactions-api.test.ts`

**Interfaces:** implement the requested interaction-request endpoints plus seller lead list/detail/respond, returning exact immutable listing context and permitted actions.

- [ ] Write failing tests for own/non-public/invalid-policy denial, exact approved snapshot pinning, mutable-row independence, seeded compatibility, create idempotency and scope, rate limit, initial transition/conversation/audit/outbox atomicity, and seller identity derivation.
- [ ] Implement request creation in one transaction with the governed category policy and existing idempotency system.
- [ ] Write failing tests for the complete transition matrix, actor separation, stale 409, repeated response, terminal rejection, concurrent single-winner response, revoked membership, cross-seller concealment, and safe lead selects.
- [ ] Implement locked optimistic transitions, immutable history, notification events, and narrow seller lead queries.
- [ ] Run `pnpm exec vitest run apps/api/test/interactions-api.test.ts -t "request|seller lead"` and require zero failures.

### Task 7: Conversations, messages, pagination, and unread state

**Files:**

- Create: `apps/api/src/interactions/conversations.controller.ts`
- Create: `apps/api/src/interactions/conversations.service.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/test/interactions-api.test.ts`

**Interfaces:** implement conversation list/detail/messages/send/read with signed keyset cursors and per-user read state.

- [ ] Write failing tests for requester/individual/org access, revoked denial, operations denial, cross-conversation concealment, terminal read-only behavior, empty/oversized/object rejection, HTML-as-text storage, idempotent send, equal-time deterministic ordering, pagination/tampering, unread/read, concurrent sequencing, and body absence from audit/outbox metadata.
- [ ] Implement party resolution before cursor parsing, locked sequence allocation, plain-text validation, rate limiting, sender-party authorization, safe audit/outbox payloads, and monotonic read state.
- [ ] Run `pnpm exec vitest run apps/api/test/interactions-api.test.ts -t "conversation|message|unread"` and require zero failures.

### Task 8: Requirement lifecycle and matching-seller privacy

**Files:**

- Create: `apps/api/src/requirements/requirements.controller.ts`
- Create: `apps/api/src/requirements/requirements.service.ts`
- Create: `apps/api/src/seller/matching-requirements.controller.ts`
- Create: `apps/api/src/seller/matching-requirements.service.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/test/interactions-api.test.ts`

**Interfaces:** implement requested requirement endpoints and `GET /seller/matching-requirements` with minimal seller DTOs.

- [ ] Write failing tests for private default, owner-only read/mutation, invalid budget/expiry/language, category-version pinning, lifecycle/version/idempotency, draft deletion boundary, and no public route.
- [ ] Implement owner CRUD/lifecycle, scheduled expiry/expiring outbox records, audit, and stable 409 behavior.
- [ ] Write failing matching tests for private denial, public-inventory qualification, draft/submitted/revision/rejected/stale denial, exact/descendant location matching, revoked/VIEWER denial, expired exclusion, and contact-data absence.
- [ ] Implement current-projection matching with explicit selects and signed pagination; do not expose an owner or direct-message action.
- [ ] Run the focused requirement tests and public route regressions.

### Task 9: Notification inbox and worker delivery/expiry

**Files:**

- Create: `apps/api/src/notifications/notifications.controller.ts`
- Create: `apps/api/src/notifications/notifications.service.ts`
- Create: `apps/worker/src/notification-delivery.test.ts`
- Create: `apps/worker/src/notification-delivery.ts`
- Create: `apps/worker/src/requirement-expiry.test.ts`
- Create: `apps/worker/src/requirement-expiry.ts`
- Modify: `apps/worker/src/outbox.processor.ts`
- Modify: `apps/worker/src/app.module.ts`
- Modify: `apps/api/src/app.module.ts`

**Interfaces:** implement notification list/read/read-all and process request/message/requirement events into `IN_APP` intents, inbox items, and delivery attempts.

- [ ] Write failing API tests for user-only access, signed pagination, unread count, read-one, read-all, and stable missing/foreign behavior.
- [ ] Write failing worker tests for one item per user/event, sender exclusion, org recipient authority, retry deduplication, attempt state, safe metadata, message-body exclusion, fenced stale claim, and retryable failure.
- [ ] Implement provider-neutral recipient resolution and atomic intent/inbox/attempt upserts inside the existing outbox fence.
- [ ] Write and satisfy worker expiry tests for scheduled active expiry, paused/closed no-op, idempotency, audit, expired notification, and multi-worker single transition.
- [ ] Run focused API/worker tests and existing outbox/publication regression tests.

### Task 10: OpenAPI and responsive bilingual web journeys

**Files:**

- Modify: `apps/api/src/common/openapi.schemas.ts`
- Modify: `apps/api/test/private-openapi.test.ts`
- Create: `apps/web/src/components/saved-listings-client.tsx`
- Create: `apps/web/src/components/interaction-request-client.tsx`
- Create: `apps/web/src/components/conversations-client.tsx`
- Create: `apps/web/src/components/requirements-client.tsx`
- Create: `apps/web/src/components/seller-leads-client.tsx`
- Create: `apps/web/src/components/notifications-client.tsx`
- Create: all requested `apps/web/src/app/account/**` and `apps/web/src/app/seller/**` route pages
- Modify: `apps/web/src/app/messages/page.tsx`
- Modify: `apps/web/src/app/listing/[slug]/page.tsx`
- Modify: `apps/web/src/components/listing-card.tsx`
- Modify: `apps/web/src/components/public-shell.tsx`
- Modify: `apps/web/src/lib/private-copy.ts`
- Modify: `apps/web/src/app/globals.css`

**Interfaces:** real saved/request/message/requirement/lead/notification clients, listing save/request actions, mobile Messages navigation, bilingual labels, and honest states.

- [ ] Add failing OpenAPI tests for every endpoint, cookie auth, CSRF, idempotency, expected version/409, cursor opacity, and privacy-safe examples; implement decorators/schemas until green.
- [ ] Add client-level pure tests where state logic is nontrivial, then implement focused components using `privateApi`, generated idempotency keys, escaped React text, and accessible form semantics.
- [ ] Compose every requested route, redirect `/messages` to `/account/messages`, batch search-card saved status, preserve sign-in return paths, and render no internal enum names.
- [ ] Add responsive CSS for small-mobile full-screen forms, 48-pixel controls, sticky actions, visible focus, non-colour statuses, loading/empty/unavailable/conflict/retry states, and demonstration labels.
- [ ] Run `pnpm exec vitest run apps/api/test/private-openapi.test.ts apps/web/src/lib` plus `pnpm typecheck` and fix only Slice 4 issues.

### Task 11: Browser E2E, migration evidence, and documentation

**Files:**

- Create: `apps/web/e2e/marketplace-interactions.spec.ts`
- Create: `scripts/verify-slice4-upgrade.ts`
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-07-21-interactions-saved-requirements-design.md`
- Modify: this plan only for checked completion/evidence notes

- [ ] Write Playwright tests for persisted save, request creation, seller response, message exchange, unauthorized denial, private/shared requirement matching, notification read, Bangla labels, mobile flow, and non-public request denial. Keep `workers: 1`, exact accessible names, hydration/URL/H1 waits, and narrow device skips.
- [ ] Verify the new E2E file fails for the missing/incomplete UI, then implement/fix until it passes on desktop and mobile where required.
- [ ] Implement the upgrade verifier: create an isolated temporary PostgreSQL database, apply only the eight base migrations, seed/insert representative legacy data, apply Slice 4, and assert eight projections and publication bindings are byte-for-byte stable.
- [ ] Update README with capabilities, routes/endpoints, state machines, privacy, in-app-only boundary, PowerShell commands, exclusions, and demonstration credentials without an OTP value.
- [ ] Self-review traceability: map every prompt acceptance bullet to a test, implementation file, or explicit exclusion; remove placeholders and contradictions.

### Task 12: Full verification, audit, commits, and draft PR

- [ ] Run focused security/lifecycle tests named in the brief, including controlled-publication regression.
- [ ] Run `pnpm install --frozen-lockfile`, `docker compose config --quiet`, `docker compose up -d`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm db:seed:verify`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build`, `pnpm format:check`, and `git diff --check origin/main...HEAD`; record exit codes and totals.
- [ ] Run clean-install reset/apply/seed verification and `pnpm exec tsx scripts/verify-slice4-upgrade.ts`; record counts and unchanged publication evidence.
- [ ] Inspect every changed file and staged diff. Audit the new migration for destructive SQL and staged paths for `.env`, OTP/session secrets, source PDF/DOCX, reports/traces, generated output, real content, and message bodies in unsafe metadata. Do not print secret values.
- [ ] Create logical commits, push `feature/interactions-saved-requirements`, and create the requested draft PR titled `feat: add saved listings and marketplace interactions` with full evidence and exclusions.
- [ ] Verify remote head, draft/open/unmerged state, review threads, and GitHub CI terminal result. Never merge or mark ready.

## Plan self-review

- Every requested domain model, endpoint, route, lifecycle, authorization rule, privacy rule, worker behavior, migration mode, seed fixture, test class, documentation item, and delivery gate maps to a task above.
- Names and boundaries are consistent with the design and current repository; no duplicate account/listing/outbox/audit/idempotency system is introduced.
- The plan has no placeholder markers, deferred product behavior, fabricated external provider, or later-slice implementation.
- Tasks are ordered so tests define contracts before schema/services/UI and each behavior has a red/green command.
- The prompt explicitly authorises design/plan and execution without another confirmation, so inline execution begins after this self-review.
