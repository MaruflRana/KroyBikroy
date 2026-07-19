# KroyBikroy Account Access and Guided Listing Drafts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a real, responsive, bilingual seller journey from acceptance-safe phone sign-in through onboarding, resumable listing draft, public-safe preview, private submission, and seller workspace visibility.

**Architecture:** Extend the existing Listing aggregate with explicit owner/origin, schema binding, optimistic versioning, and immutable snapshots. Keep NestJS authoritative for opaque-cookie sessions, CSRF/origin enforcement, account/organization authorization, draft commands, idempotency, audit, and transactional outbox; keep Next.js as server-rendered route composition with small client islands for authentication and autosave.

**Tech Stack:** Node.js 24.14.1, pnpm 11.9.0, TypeScript 6, Next.js 16.2 App Router, React 19.2, NestJS 11, Prisma 6, PostgreSQL 17, Redis 7/BullMQ 5, Zod 4, Vitest 4, Supertest 7, Playwright 1.61, Docker Compose.

## Global Constraints

- Branch is exactly `feature/account-and-guided-posting`; never work on or merge `main`.
- REST/JSON remains under `/api/v1`; controllers expose explicit DTOs, never Prisma models.
- PostgreSQL is authoritative; Redis/BullMQ is never durable business state.
- `AUTH_OTP_MODE=acceptance` requires non-empty local-only `ACCEPTANCE_OTP_CODE` and `AUTH_OTP_HASH_SECRET`, and is rejected in production.
- No OTP, raw session/CSRF token, full phone, private draft content, exact location, evidence, reviewer note, or sensitive hash enters logs, audit metadata, HTML, or public DTOs.
- Auth uses a hashed random server session, `HttpOnly`, `SameSite=Lax`, explicit expiry, production `Secure`, rotation/replacement, revocation, origin checks, and CSRF header/cookie checks.
- Normal account DTOs cannot assign administrator, moderator, reviewer, support, operations, or other privileged roles.
- Every user-created listing has exactly one individual or organization owner; every organization write rechecks active posting membership.
- This slice exposes only `DRAFT -> SUBMITTED`; it has no user-controlled `PUBLISHED` transition.
- `DRAFT` and `SUBMITTED` never enter public search/detail; submission removes any stale public projection.
- `CategoryVersion.publicAttributeSchema` is the authoritative bounded validation source and its version is frozen into every `ListingVersion`.
- Existing eight seeded public listings, category/location activation, public contracts, design tokens, and search behavior remain stable.
- English and Bangla cover every critical new route; mobile uses full-screen steps, 48px targets, sticky actions, and no hover dependency.
- Media/evidence/contact/exact address/coordinates are absent; the existing category illustration and an explicit slice limitation replace upload UI.
- Follow red-green-refactor for every production behavior and retain fresh command evidence before commits and completion claims.

---

## Repository map for this slice

- `packages/config/src/index.ts`: fail-closed OTP/security environment parsing.
- `packages/domain/src/auth.ts`: Bangladesh phone, OTP hashing, session hashing/cookie options.
- `packages/domain/src/category-schema.ts`: formal schema parser and server validation.
- `packages/domain/src/draft.ts`: draft transition and completeness rules.
- `packages/contracts/src/account.ts`, `listing-drafts.ts`: transport-safe account/private listing DTOs.
- `apps/api/src/auth/*`: challenges, verification, session actor, cookie issuance, revocation.
- `apps/api/src/common/security/*`: origin, CSRF, session guards/decorators and validation envelope.
- `apps/api/src/account/*`, `organizations/*`: onboarding and bounded professional membership.
- `apps/api/src/listing-drafts/*`, `seller/*`: owned draft commands, preview/read models, submission.
- `apps/api/src/audit/*`: append-only safe audit service.
- `apps/worker/src/outbox-projection.*`: retryable PostgreSQL outbox projection processing.
- `apps/web/src/app/*`: approved account/post/seller routes.
- `apps/web/src/components/*`: auth, onboarding, guided posting, draft/seller UI.
- `prisma/schema.prisma`, new migration, `seed.ts`, `seed-data.ts`: additive persistence and synthetic accounts.

### Task 1: Fail-closed authentication domain and configuration

**Files:**

- Create: `packages/domain/src/auth.ts`
- Create: `packages/domain/src/auth.test.ts`
- Modify: `packages/domain/src/index.ts`
- Modify: `packages/config/src/index.ts`
- Modify: `packages/config/src/config.test.ts`
- Modify: `packages/observability/src/index.ts`
- Modify: `packages/observability/src/index.test.ts`

**Interfaces:**

```ts
export function normalizeBangladeshPhone(value: string): string;
export function hashOtp(challengeId: string, code: string, secret: string): string;
export function hashSessionToken(token: string): string;
export function sessionCookieOptions(input: { production: boolean; expiresAt: Date }): {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  expires: Date;
};
export interface AppEnvironment {
  otpMode: "disabled" | "acceptance";
  acceptanceOtpCode: string | null;
  otpHashSecret: string | null;
  webOrigin: string;
}
```

- [ ] Write failing tests accepting `01712345678`, `8801712345678`, and `+880 1712-345678`; rejecting invalid prefixes/lengths; producing deterministic non-OTP hashes; redacting case-insensitive phone/OTP/session/cookie keys; and rejecting production acceptance mode or empty acceptance secrets.
- [ ] Run `pnpm vitest run packages/domain/src/auth.test.ts packages/config/src/config.test.ts packages/observability/src/index.test.ts` and confirm failures name missing auth exports/config fields.
- [ ] Implement strict normalization, HMAC-SHA256 OTP hashing, SHA-256 high-entropy token hashing, production-aware cookie options, empty-string preprocessing, disabled safe default mode, and recursive case-insensitive redaction.
- [ ] Run the same focused command and `pnpm --filter @kroybikroy/domain typecheck`; require zero failures.
- [ ] Commit only these files as `feat: add fail-closed authentication primitives` after diff/secret checks.

### Task 2: Additive account, ownership, version, idempotency, audit, and outbox schema

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260719_account_and_guided_posting/migration.sql`
- Modify: `prisma/schema.test.ts`
- Modify: `prisma/seed-data.ts`
- Modify: `prisma/seed-data.test.ts`
- Modify: `prisma/seed.ts`
- Modify: `packages/testkit/src/ids.ts`

**Interfaces:**

```text
UserAccount -> PhoneIdentity[], Session[], OrganizationMembership[], Listing[]
OtpChallenge -> canonical phone + otp hash + expiry/attempt/consume/invalidate state
Session -> token hash + csrf hash + explicit expiry/revocation/device metadata
Organization -> OrganizationMembership[]
Listing -> origin + listingMode + ownerUser xor ownerOrganization + ListingVersion[]
IdempotencyRecord -> actor/scope/key unique + request hash + safe result
AuditEvent -> append-only application writes and safe metadata
OutboxEvent -> aggregate/type/version unique + retry/processing state
```

- [ ] Extend schema tests first to assert all exact model names, relations, unique/index constraints, nullable early-draft fields, immutable snapshot fields, no OTP/token in audit/outbox payload contracts, and an SQL XOR ownership check.
- [ ] Extend seed tests first to require buyer, seller, professional member, posting-authorized organization member, non-authorized organization viewer, and unchanged eight published listing IDs without reusable credentials.
- [ ] Run `pnpm vitest run prisma/schema.test.ts prisma/seed-data.test.ts` and confirm missing-model/seed failures.
- [ ] Add Prisma enums/models and write a new migration that alters but does not edit the initial migration, backfills existing listings as `SEEDED`, preserves public data, and adds the owner check/indexes/foreign keys.
- [ ] Formalize every seeded category schema with `schemaVersion`, stable fields, localized labels, required flags, enum allowlists, and numeric/string bounds; seed synthetic accounts/organization/memberships without OTP secrets.
- [ ] Update reset order and create logic so two `pnpm db:seed` runs produce the same accepted state.
- [ ] Run `pnpm db:generate`, focused schema/seed tests, `pnpm db:migrate`, and `pnpm db:seed` twice.
- [ ] Commit as `feat: add account and listing ownership schema` after proving the migration is additive.

### Task 3: OTP challenges and revocable sessions under API TDD

**Files:**

- Create: `apps/api/src/auth/auth.controller.ts`
- Create: `apps/api/src/auth/auth.service.ts`
- Create: `apps/api/src/auth/auth.dto.ts`
- Create: `apps/api/src/auth/auth.configuration.ts`
- Create: `apps/api/src/auth/session-cookie.ts`
- Create: `apps/api/src/common/security/actor.ts`
- Create: `apps/api/src/common/security/current-actor.decorator.ts`
- Create: `apps/api/src/common/security/session.guard.ts`
- Create: `apps/api/src/common/security/mutation-origin.guard.ts`
- Create: `apps/api/src/common/security/csrf.guard.ts`
- Create: `apps/api/src/common/security/cookies.ts`
- Create: `apps/api/test/authentication.spec.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/src/bootstrap.ts`
- Modify: `apps/api/src/common/api-exception.filter.ts`
- Modify: `apps/api/src/common/public-api.exception.ts`

**Interfaces:**

```text
POST /api/v1/auth/otp/challenges
POST /api/v1/auth/otp/verifications
GET  /api/v1/auth/me
POST /api/v1/auth/logout
GET  /api/v1/auth/sessions
DELETE /api/v1/auth/sessions/:sessionId
```

- [ ] Write failing Supertest cases for invalid phone, response OTP absence, expiry, one-time use, five failed attempts, three-request resend window, cookie attributes, fresh-session rotation, signed-out rejection, current/named revocation, allowed origin, rejected cross-origin, and missing CSRF.
- [ ] Set test-only environment values before Nest module compilation; run `pnpm vitest run apps/api/test/authentication.spec.ts` and confirm endpoint-not-found failures.
- [ ] Add global boundary validation with whitelist/forbid-unknown fields and stable field errors; implement challenge/request limits, transactionally consumed verification, account lookup/create, session/csrf cookies, actor loading, security guards, safe audits, logout and revocation.
- [ ] Run authentication tests and existing `apps/api/test/public-marketplace.spec.ts`; require public contract compatibility.
- [ ] Run focused names with `pnpm vitest run apps/api/test/authentication.spec.ts -t "production|revoked|CSRF"`.
- [ ] Commit as `feat: add account and session foundation` after cookie/log/audit privacy review.

### Task 4: Role-aware onboarding and bounded organizations

**Files:**

- Create: `packages/contracts/src/account.ts`
- Modify: `packages/contracts/src/index.ts`
- Create: `apps/api/src/account/account.controller.ts`
- Create: `apps/api/src/account/account.service.ts`
- Create: `apps/api/src/account/account.dto.ts`
- Create: `apps/api/src/organizations/organizations.controller.ts`
- Create: `apps/api/src/organizations/organizations.service.ts`
- Create: `apps/api/src/organizations/organizations.dto.ts`
- Create: `apps/api/test/account-authorization.spec.ts`
- Modify: `apps/api/src/app.module.ts`

**Interfaces:**

```text
GET   /api/v1/account
PATCH /api/v1/account
POST  /api/v1/organizations
GET   /api/v1/organizations
POST  /api/v1/organizations/:organizationId/select
```

- [ ] Write failing API tests for each allowed account path, required onboarding before posting, rejection of `role=ADMIN|MODERATOR|REVIEWER|SUPPORT|OPERATIONS`, controlled seeded membership selection, organization creation, viewer denial, poster/owner allowance, and revoked-session denial.
- [ ] Run `pnpm vitest run apps/api/test/account-authorization.spec.ts` and confirm missing-route failures.
- [ ] Implement explicit DTOs, account patch allowlist, display-name limits, selected organization validation, synthetic organization creation, bounded membership permissions, and safe onboarding audit.
- [ ] Run focused tests plus authentication/public regressions and workspace typecheck.
- [ ] Fold these files into `feat: add account and session foundation` only if that commit is not yet created; otherwise commit `feat: add role-aware account onboarding`.

### Task 5: Category schema validation and owned draft commands

**Files:**

- Create: `packages/domain/src/category-schema.ts`
- Create: `packages/domain/src/category-schema.test.ts`
- Create: `packages/domain/src/draft.ts`
- Create: `packages/domain/src/draft.test.ts`
- Modify: `packages/domain/src/index.ts`
- Create: `packages/contracts/src/listing-drafts.ts`
- Modify: `packages/contracts/src/marketplace.ts`
- Modify: `packages/contracts/src/index.ts`
- Modify: `apps/api/src/catalog/catalog.service.ts`
- Create: `apps/api/src/listing-drafts/listing-drafts.controller.ts`
- Create: `apps/api/src/listing-drafts/listing-drafts.service.ts`
- Create: `apps/api/src/listing-drafts/listing-drafts.dto.ts`
- Create: `apps/api/src/listing-drafts/listing-draft.mapper.ts`
- Create: `apps/api/src/listing-drafts/idempotency.service.ts`
- Create: `apps/api/src/audit/audit.service.ts`
- Create: `apps/api/src/seller/seller.controller.ts`
- Create: `apps/api/src/seller/seller.service.ts`
- Create: `apps/api/test/listing-drafts.spec.ts`
- Modify: `apps/api/src/app.module.ts`

**Interfaces:**

```text
POST  /api/v1/listing-drafts                Idempotency-Key required
GET   /api/v1/listing-drafts
GET   /api/v1/listing-drafts/:id
PATCH /api/v1/listing-drafts/:id            expectedVersion required
POST  /api/v1/listing-drafts/:id/submit     Idempotency-Key + expectedVersion
GET   /api/v1/seller/listings
```

- [ ] Write failing pure tests for valid/invalid schema values, unknown fields, enum/type/string/number bounds, frozen schema version, draft completeness, and `DRAFT -> SUBMITTED` only.
- [ ] Run pure tests and confirm missing exports.
- [ ] Implement the bounded schema parser/validator and transition rules; project safe `postingFields` from active category versions.
- [ ] Write failing API tests for idempotent creation, active category, supported mode, inactive location, individual/org ownership, cross-account concealment, unauthorized organization viewer, resume, save version increment, stale 409 `currentVersion`, submitted read-only state, exact preview equality, and no direct publish field.
- [ ] Run `pnpm vitest run apps/api/test/listing-drafts.spec.ts` and confirm missing-route failures.
- [ ] Implement serializable/conditional draft transactions, owner policy, immutable versions, safe mappers, idempotency request digests, audit writes, list/detail/preview-safe responses, and seller query.
- [ ] Run pure/API focused tests plus all existing API tests and typecheck.
- [ ] Commit as `feat: add guided listing drafts`.

### Task 6: Atomic submission outbox and idempotent projection worker

**Files:**

- Modify: `apps/api/src/listing-drafts/listing-drafts.service.ts`
- Create: `apps/api/test/listing-submission.spec.ts`
- Create: `apps/worker/src/worker-prisma.service.ts`
- Create: `apps/worker/src/outbox-projection.processor.ts`
- Create: `apps/worker/src/outbox-projection.processor.test.ts`
- Modify: `apps/worker/src/app.module.ts`
- Remove: `apps/worker/src/search-projection.processor.ts`
- Modify: `apps/worker/package.json`

**Interfaces:**

```ts
export class OutboxProjectionProcessor {
  processBatch(limit?: number): Promise<{ processed: number; failed: number }>;
  processEvent(eventId: string): Promise<"processed" | "already_processed">;
}
```

- [ ] Write failing API tests proving repeated same/different-key submission returns one `SUBMITTED` listing, submission appends an immutable version, outbox and state commit atomically, audit metadata contains no draft content, and search/detail return no draft/submitted record.
- [ ] Write a failing worker test with a deliberately inserted stale search projection and `listing.submitted` outbox event; expect projection removal, processed status, and replay idempotency.
- [ ] Run `pnpm vitest run apps/api/test/listing-submission.spec.ts apps/worker/src/outbox-projection.processor.test.ts` and confirm failures identify missing transaction/processor behavior.
- [ ] Implement submission in one serializable PostgreSQL transaction and worker `FOR UPDATE SKIP LOCKED` claim/retry processing; delete/disable projections whenever authoritative source state is not `PUBLISHED`.
- [ ] Run focused tests including `-t "atomic|public|projection"`, then all API/worker tests and builds.
- [ ] Commit as `feat: add listing submission audit and outbox`.

### Task 7: Bilingual responsive account and guided posting UI

**Files:**

- Create: `apps/web/src/lib/private-api.ts`
- Create: `apps/web/src/lib/client-api.ts`
- Create: `apps/web/src/lib/auth-navigation.ts`
- Modify: `apps/web/src/lib/locale.ts`
- Create: `apps/web/src/components/auth/sign-in-form.tsx`
- Create: `apps/web/src/components/auth/verify-phone-form.tsx`
- Create: `apps/web/src/components/account/onboarding-form.tsx`
- Create: `apps/web/src/components/account/session-list.tsx`
- Create: `apps/web/src/components/posting/new-draft-form.tsx`
- Create: `apps/web/src/components/posting/guided-draft-form.tsx`
- Create: `apps/web/src/components/posting/draft-list.tsx`
- Create: `apps/web/src/components/posting/listing-preview.tsx`
- Create: `apps/web/src/app/sign-in/page.tsx`
- Create: `apps/web/src/app/verify-phone/page.tsx`
- Create: `apps/web/src/app/onboarding/page.tsx`
- Modify: `apps/web/src/app/account/page.tsx`
- Create: `apps/web/src/app/account/security/page.tsx`
- Modify: `apps/web/src/app/post/page.tsx`
- Create: `apps/web/src/app/post/new/page.tsx`
- Create: `apps/web/src/app/post/[draftId]/page.tsx`
- Create: `apps/web/src/app/post/[draftId]/preview/page.tsx`
- Create: `apps/web/src/app/seller/page.tsx`
- Create: `apps/web/src/app/seller/listings/page.tsx`
- Create: `apps/web/src/app/seller/listings/[id]/page.tsx`
- Modify: `apps/web/src/components/public-shell.tsx`
- Modify: `apps/web/src/app/globals.css`
- Create: `apps/web/src/lib/posting-copy.test.ts`

**Interfaces:**

```ts
export function clientMutation<T>(path: string, init: RequestInit): Promise<T>;
export async function privateServerGet<T>(path: string): Promise<T | null>;
export function safeReturnTo(value: string | undefined, fallback: string): string;
```

- [ ] Write failing content/helper tests for English/Bangla account, security, intent, category, details, public-location privacy, save states, preview, submitted outcome, and seller status labels with no internal enum leakage.
- [ ] Run the focused web helper test and confirm missing export/copy failures.
- [ ] Implement client mutation/cookie CSRF handling, safe return routing, server cookie forwarding with private/no-store fetches, and complete bilingual copy.
- [ ] Implement sign-in/verify/onboarding/account/security routes and forms with no auth localStorage token.
- [ ] Implement POST-001/002 new-draft entry, POST-003/004 autosave form, POST-009 draft list/resume, POST-007 exact public-safe preview, POST-008 submission outcome, and SEL-001/002 private workspace pages.
- [ ] Append scoped responsive CSS using existing tokens: 48px targets, small-mobile full-screen steps, sticky primary action, visible focus/errors/save state, demo banner, and no hover-only action.
- [ ] Run web test, lint, typecheck, and production build; apply the React best-practices checklist to every new client component.
- [ ] Commit UI together with browser tests in Task 8 as `test: cover authenticated posting journey` or separately as `feat: add guided posting experience` if the diff is reviewable alone.

### Task 8: Browser journey, migration/seed regression, and privacy evidence

**Files:**

- Create: `apps/web/e2e/account-and-guided-posting.spec.ts`
- Modify: `apps/web/e2e/public-marketplace.spec.ts`
- Modify: `playwright.config.ts`
- Modify: `.github/workflows/ci.yml`

**Interfaces:** Playwright reads `ACCEPTANCE_OTP_CODE` from process environment and never prints or snapshots it; API/web processes inherit the same value.

- [ ] Write Playwright tests before UI completion for English individual-seller challenge/verification/onboarding, property-rent draft creation, save/leave/resume, preview, submit, seller workspace, public-search absence, Bangla critical labels, mobile account/post navigation, and practical conflict recovery.
- [ ] Run `pnpm test:e2e -- --grep "account|guided|submitted|Bangla|mobile"` and confirm the new journey fails at the first missing behavior before final UI implementation.
- [ ] Finish only the minimum UI/API corrections needed for green; never place the OTP in browser HTML or a screenshot assertion.
- [ ] Run the focused E2E command, then all Playwright projects and existing public regression tests.
- [ ] Update CI with safe secret-presence expectations: acceptance OTP and hash secret come from CI secret/environment configuration, never committed values.
- [ ] Commit as `test: cover authenticated posting journey`.

### Task 9: Documentation, ADR, complete verification, review, and publication

**Files:**

- Modify: `.env.example`
- Modify: `README.md`
- Create: `docs/adr/0002-account-sessions-and-listing-submission.md`

**Interfaces:** README provides exact PowerShell environment setup and route/API/migration commands with empty/local placeholders, while ADR records sessions, acceptance OTP adapter, ownership, optimistic concurrency, idempotency, and transactional outbox.

- [ ] Update `.env.example` with empty `ACCEPTANCE_OTP_CODE`/`AUTH_OTP_HASH_SECRET`, disabled mode, web origin, cookie/lifetime/limit configuration, and no value that can authenticate.
- [ ] Update README with capabilities, PowerShell setup, non-production warning, routes/APIs, migration/seed, security controls, demo disclosure, and exact intentional exclusions.
- [ ] Add ADR with context, decisions, consequences, rollback, and rejected alternatives.
- [ ] Run focused tests separately for production-mode OTP protection, session revocation, cross-account draft denial, optimistic conflict, submission/outbox atomicity, and `DRAFT`/`SUBMITTED` invisibility.
- [ ] Run in exact order: `pnpm install`, `docker compose config`, `docker compose up -d`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build`, `pnpm format:check`, `git diff --check`.
- [ ] Inspect browser-visible desktop/mobile routes and capture local evidence without staging generated screenshots, traces, reports, `.env`, or secrets.
- [ ] Inspect status, staged/unstaged diff, migration additivity, and public compatibility; run a value-free secret-pattern scan and verify ignored source DOCX/PDF files are not staged.
- [ ] Self-review against every prompt section and fix Critical/Important findings; the requested reviewer-subagent workflow is not used because current multi-agent policy prohibits delegation unless explicitly requested.
- [ ] Commit docs as `docs: document account and posting slice`, push only `feature/account-and-guided-posting`, and create an unmerged PR to `main` titled `feat: add account access and guided listing drafts` with scope, architecture, migration, security, workflow, evidence, exclusions, rollback, and non-public confirmation.

## Plan self-review

- G1/G3 account, posting, drafts, preview, submission, seller screens, bilingual/mobile, negative states, and demo disclosure map to Tasks 3-8.
- G4 identity, organization, listing ownership, schema-version binding, optimistic concurrency, idempotency, append-only audit semantics, transactional outbox, worker projection removal, and stable errors map to Tasks 1-6.
- G5 migration/seed, authorization, API, E2E, security/privacy, accessibility, regression, documentation, evidence, review, commit, push, and PR gates map to Tasks 2-9.
- Every production behavior is preceded by an explicit failing-test step and exact focused command.
- All names used by later tasks are defined in earlier interfaces; no step contains an undecided placeholder or activates a deferred slice.
