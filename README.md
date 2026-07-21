# KroyBikroy

KroyBikroy is a bilingual, responsive marketplace foundation for Bangladesh. It includes the approved public marketplace, account access and guided listing drafts, controlled review/publication, and Slice 4 private marketplace interactions: saved listings, contextual requests, participant-only messaging, requirement posts, seller leads, and outbox-driven in-app notifications.

All included marketplace records are synthetic and visibly labelled **“Demonstration data.”** This slice does not claim that users, sellers, products, properties, or documents are verified.

## Architecture

- `apps/web` — Next.js App Router public web experience
- `apps/api` — NestJS REST API and runtime OpenAPI documentation
- `apps/worker` — NestJS/BullMQ worker process boundary
- `packages/contracts` — transport-safe shared TypeScript contracts
- `packages/domain` — framework-independent category, location, listing, privacy, and search behavior
- `packages/ui` — shared presentation components
- `packages/config` — strict environment validation and Redis URL parsing
- `packages/observability` — recursive sensitive-field redaction
- `packages/testkit` — deterministic synthetic fixture identifiers
- `prisma` — PostgreSQL schema, migration, and deterministic demonstration seed

The API never returns Prisma models directly. Public listing DTOs omit exact coordinates, exact private addresses, private identifiers, evidence references, internal notes, and contact phone numbers.

## Prerequisites

- Windows 10/11 with PowerShell
- Node.js `24.x`
- pnpm `11.9.x`
- Docker Desktop with Docker Compose

The local PostgreSQL host port is `55432` to avoid common conflicts with an existing PostgreSQL service on `5432`. Redis uses `6379`.

## Windows setup

Run from the repository root:

```powershell
Copy-Item .env.example .env
pnpm install
docker compose config
docker compose up -d
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open:

- Web: <http://localhost:3000>
- API health: <http://localhost:4000/api/v1/health>
- OpenAPI UI: <http://localhost:4000/api/docs>
- OpenAPI JSON: <http://localhost:4000/api/docs-json>

`pnpm dev` builds internal workspace packages first, then runs the web, API, and worker concurrently. Stop all three with `Ctrl+C`.

## Required commands

```powershell
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm db:migrate
pnpm db:seed
```

Additional useful commands:

```powershell
pnpm db:generate
pnpm db:reset
pnpm format:check
pnpm test:architecture
pnpm exec playwright install chromium
```

`pnpm db:seed` is deterministic, upserts only stable demonstration fixtures, preserves unrelated data, and refuses to run when `NODE_ENV=production`. `pnpm db:seed:verify` exercises that preservation guarantee with a temporary sentinel account.

## Public routes

| Route                           | Approved screen / behavior                               |
| ------------------------------- | -------------------------------------------------------- |
| `/`                             | PUB-001 responsive homepage                              |
| `/locations`                    | PUB-002 canonical location selector and familiar aliases |
| Homepage/search input           | PUB-003 live search suggestions                          |
| `/search`                       | PUB-004 results, category/location filters, and sorting  |
| `/search?q=...` with no match   | PUB-005 zero-result rescue                               |
| `/listing/[slug]`               | PUB-006 public-safe category-specific detail             |
| `/messages`                     | Redirect to the authenticated conversation inbox         |
| `/sign-in`, `/verify-phone`     | Phone access and OTP verification                        |
| `/onboarding`                   | Individual, seller, or professional onboarding           |
| `/account`, `/account/security` | Account summary and revocable sessions                   |
| `/post`, `/post/new`            | Draft list, intent, and category selection               |
| `/post/[draftId]`               | Dynamic details, public location, privacy, and autosave  |
| `/post/[draftId]/preview`       | Exact saved public-representation preview                |
| `/seller`, `/seller/listings`   | Seller overview and private listing workspace            |
| `/seller/listings/[id]`         | Review cycles, governed outcome, and publication state   |
| `/ops`                          | Distinct internal operations entry                       |
| `/ops/listing-reviews`          | Role-protected review queue and filters                  |
| `/ops/listing-reviews/[caseId]` | Exact submitted snapshot and governed review decision    |
| `/account/saved`                | Actor-owned saved listings and unavailable tombstones    |
| `/account/requests/[id]`        | Buyer request state, history, and permitted actions      |
| `/account/messages/[id]`        | Participant-only, plain-text conversation                |
| `/account/requirements/[id]`    | Private requirement lifecycle                            |
| `/account/notifications`        | Actor-owned in-app notification inbox                    |
| `/seller/leads/[id]`            | Authorised seller request context and response           |
| `/seller/requirements`          | Minimal matching-seller requirement feed                 |

Use `?lang=bn` for Bangla interface content. Selected canonical locations are carried as `location` and a public label, while the API applies descendant-aware filtering through the search projection.

## REST API

All public JSON endpoints are under `/api/v1`:

- `GET /health`
- `GET /categories`
- `GET /locations/search?q=...`
- `GET /locations/:id/children`
- `GET /search?q=...&category=...&location=...&sort=...`
- `GET /listings/:slug`

Errors use a stable envelope with a code, message key, request ID, field errors, and retryable flag. Unexpected failures return only that public envelope; the server records the exception name, safe stack frames, and request ID while deliberately omitting the exception message, so operators retain diagnostics without logging user content or returning internals to clients.

## Demonstration coverage

The deterministic seed provides one published record for each approved representative area: residential property rent, property sale, land/plot, mobile/electronics, vehicle, service, job, and rental item. Locations include several Dhaka areas, Purbachal in Narayanganj, and Agrabad in Chattogram to exercise the nationwide-ready hierarchy.

No real personal information, NID information, exact private address, real phone number, ownership document, or evidence reference is included.

## Acceptance-only phone verification

No SMS provider is connected in this slice. Local development and browser acceptance tests use a deterministic adapter only when it is explicitly enabled. There is no default OTP and no value is committed.

From PowerShell, after copying `.env.example`, configure the current process without writing the values to a file:

```powershell
$env:WEB_ORIGIN = "http://localhost:3000"
$env:AUTH_OTP_MODE = "acceptance"
$env:ACCEPTANCE_OTP_CODE = Read-Host "Enter a local-only 6 to 10 digit acceptance OTP"
$otpSecretBytes = New-Object byte[] 32
$otpRandom = [Security.Cryptography.RandomNumberGenerator]::Create()
$otpRandom.GetBytes($otpSecretBytes)
$otpRandom.Dispose()
$env:AUTH_OTP_HASH_SECRET = -join ($otpSecretBytes | ForEach-Object { $_.ToString("x2") })
pnpm dev
```

Use the value you entered when the verification screen asks for the code. Keep this shell local. Do not save, commit, paste into logs, or share either value. Starting with `NODE_ENV=production` while `AUTH_OTP_MODE=acceptance` fails immediately by design.

To run browser acceptance tests in the same PowerShell session:

```powershell
docker compose up -d
pnpm db:migrate
pnpm db:seed
pnpm test:e2e
```

Set `AUTH_OTP_MODE=disabled` when account access is not being exercised.

## Account and posting API

All endpoints remain under `/api/v1`. Public endpoints are unchanged. The private surface adds:

- `POST /auth/otp/challenges`
- `POST /auth/otp/verifications`
- `GET /auth/me`
- `POST /auth/logout`
- `GET /auth/sessions`
- `DELETE /auth/sessions/:sessionId`
- `GET /account`
- `PATCH /account`
- `POST /organizations`
- `GET /organizations`
- `POST /organizations/:organizationId/select`
- `GET /posting/configuration`
- `POST /listing-drafts`
- `GET /listing-drafts`
- `GET /listing-drafts/:id`
- `PATCH /listing-drafts/:id`
- `POST /listing-drafts/:id/submit`
- `POST /listing-drafts/:id/resubmit`
- `GET /seller/listings`
- `GET /seller/listings/:id`
- `PATCH /seller/listings/:id/revision`
- `GET /seller/listings/:id/review-history`
- `GET /ops/listing-reviews?status=...&limit=...&cursor=...`
- `GET /ops/listing-reviews/:caseId`
- `POST /ops/listing-reviews/:caseId/claim`
- `POST /ops/listing-reviews/:caseId/release`
- `POST /ops/listing-reviews/:caseId/start`
- `POST /ops/listing-reviews/:caseId/decisions`

Draft creation, submission, resubmission, and review transitions require an `Idempotency-Key` header. Draft/revision updates require `expectedVersion`; review transitions require `expectedCaseVersion`, and decisions require the exact `reviewedSubmissionVersionId`. Stale mutations receive HTTP `409` with the current version in the stable error envelope. Authenticated mutations require both the configured browser origin and the session-bound CSRF token.

The legacy `/listing-drafts` reads and their create, update, and submit responses retain the Slice 2 `ListingDraftDto` contract: only `DRAFT` or `SUBMITTED` status and no Slice 3 lifecycle fields. The wider `SellerListingDto` is returned only from `/seller/listings`, the explicit seller revision update, and resubmission. Posting clients use the seller routes for revision and lifecycle reads, so existing v1 draft clients are not silently widened.

## Operations acceptance accounts

The deterministic seed adds two credential-free synthetic accounts:

| Purpose          | Synthetic phone | Operational role   | Account path                                             |
| ---------------- | --------------- | ------------------ | -------------------------------------------------------- |
| Listing reviewer | `01700000301`   | `LISTING_REVIEWER` | Individual seller (used to prove self-review is denied)  |
| Operations lead  | `01700000302`   | `OPERATIONS_LEAD`  | Individual (no seller posting authority in this fixture) |

They authenticate through the same local acceptance OTP configured in the current shell. The seed contains no OTP, password, raw session token, or reusable credential. Normal accounts cannot create or modify operational assignments through any public API.

Governed reason definitions are versioned and seeded additively. The operations UI derives the English and Bangla seller notice from the selected reason. Reviewer free text is restricted to an internal note and is never returned to sellers or public routes. Approval records only completion of the publication checklist; it does not add a verification or trust badge.

## Slice 4 interaction contract

Authenticated interaction endpoints remain under `/api/v1`:

- saved listings: `GET /saved-listings`, `GET /saved-listings/status`, `PUT /saved-listings/:listingId`, and `DELETE /saved-listings/:listingId`;
- requests and leads: `POST/GET /interaction-requests`, request detail/respond/cancel, and seller lead list/detail/respond;
- conversations: conversation list/detail, paginated messages, message append, and mark-read;
- requirements: create/list/detail/edit/delete-draft, activate/pause/close, and seller matching;
- notifications: paginated list, read one, and read all.

Authenticated mutations require the configured `Origin` and session-bound CSRF token. Request creation, request transitions, message append, requirement creation, and requirement lifecycle transitions additionally require an actor-scoped `Idempotency-Key`. Material request and requirement writes use `expectedVersion`; stale writes return `409` with the current version. Conversation, message, seller-lead, matching-requirement, and notification feeds use signed opaque keyset cursors.

Request state is `REQUESTED -> PROPOSED -> ACCEPTED | DECLINED | CANCELLED | EXPIRED`, with direct `REQUESTED -> ACCEPTED | DECLINED | CANCELLED | EXPIRED` also permitted. Only the authorised seller can propose, accept, or decline; only the requester can cancel. Terminal conversations stay readable and reject new messages. Request expiry is represented but no automatic request-expiry policy is configured in this slice.

Requirement state is `DRAFT -> ACTIVE -> PAUSED -> ACTIVE -> CLOSED`, with `ACTIVE -> EXPIRED`. Visibility defaults to `PRIVATE`; only `ACTIVE`, unexpired, explicitly `MATCHING_SELLERS` requirements can reach the minimal seller feed, and only when the seller currently controls matching public-ready inventory. There is no public requirement route and no seller-to-requirement-owner direct-message action.

Notifications use the transactional outbox and a provider-neutral intent boundary, but only `IN_APP` is active. There is no SMS, email, push, or fabricated external-provider delivery. The worker delivers request, response, message, and requirement-expired notifications idempotently; a separate approaching-expiry reminder schedule is not configured. Message bodies and private notes never enter audit/outbox/notification metadata.

The eight seeded public listings remain unchanged. Separate private `SeededListingSellerContext` rows provide interaction ownership without rewriting their established `SEEDED` listing ownership or public projections. The deterministic fixture also adds saved, individual/organisation request, conversation/message/read-state, private/shared requirement, policy, and notification records. Acceptance OTP values remain environment-only and are never seeded.

Run the current migration and repeatable seed from PowerShell:

```powershell
pnpm install --frozen-lockfile
docker compose config --quiet
docker compose up -d
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm db:seed:verify
```

Run the isolated pre-Slice 4 upgrade proof with this exact command. The script creates a uniquely named local PostgreSQL database, applies only the eight base migrations, inserts representative account/organisation/publication/review/revision data, applies Slice 4, runs the seed twice, validates preservation and the eight seeded bindings, then removes the temporary database in `finally`:

```powershell
& .\scripts\verify-slice4-upgrade.ps1
```

Run browser acceptance in a local shell after configuring the acceptance-only OTP environment shown above:

```powershell
pnpm test:e2e
```

Slice 4 intentionally excludes attachments, media/evidence, verification or trust badges, moderation, payments, job applications, rental handover/return, property confirmation outcomes, public requirements, seller outreach from a requirement, external notification providers, and automatic request expiry.

## Database lifecycle

All merged migrations remain unchanged. Apply the additive Slice 2 and Slice 3 migrations and upsert deterministic synthetic data with:

```powershell
pnpm install
docker compose config
docker compose up -d
pnpm db:migrate
pnpm db:seed
```

The seed retains the original eight `PUBLISHED` public records, the Slice 2 account and organisation fixtures, and adds the two operational accounts plus nine governed review reasons. Re-running it never deletes unrelated accounts, drafts, review cases, decisions, listing versions, audit records, outbox events, or projections. Acceptance credentials always come from the local environment, never the seed.

### Slice 3.1 hardening contract

For a reviewed user-created listing, the immutable approved `SUBMISSION` snapshot is the public source of truth. The approval transaction binds the listing to the exact submission, decision, resulting approval version, and numeric projection version. The publication worker resolves that exact tuple, validates the allowlisted snapshot fields, and writes the complete public representation to `ListingSearchDocument`. Public search reads only that document. Public detail additionally requires authoritative `PUBLISHED` state and an exact match between the document and the listing's publication binding. Seller lifecycle responses expose `VIEW_PUBLIC`, `publicSlug`, and `PUBLISHED` processing state only when that same complete tuple matches; an unbound or stale projection remains `PREPARING_PUBLICATION`. Missing, invalid, or mismatched bindings fail closed and remain retryable at the worker boundary. The eight seeded public listings keep their existing version-based compatibility path.

PostgreSQL enforces the same-listing relationships with composite foreign keys: a case and its submission version, a decision and its case/submission pair, a decision and any resulting version, the listing's publication tuple, and the public projection's current tuple. One case per submission and one cycle number per listing remain unique. The projection-to-publication binding uses `ON UPDATE RESTRICT`, so changing a publication tuple cannot relabel stale projection content; any future re-publication flow must remove the old projection before rebinding and then rebuild it from the newly approved snapshot. These constraints are implemented in `20260720183000_slice_3_1_publication_bindings`; the earlier Slice 3 migrations are unchanged. Some overlapping composite foreign keys cannot be represented faithfully alongside the existing Prisma relations, so the reviewed SQL and `prisma/schema.test.ts` are the drift authority for those constraints.

The operations queue uses descending `createdAt`, then descending stable case ID, backed by filtered and unfiltered `(createdAt, id)` indexes. `limit` defaults to `25`, accepts `1` through `100`, and values outside that range return the normal validation-error envelope. `cursor` is an opaque, versioned keyset cursor that includes the active status filter; malformed cursors and filter reuse return stable errors. Responses contain `items`, `nextCursor` (or `null`), and `hasMore`, in addition to the existing role and demonstration-data label. Queue queries select only fields needed by queue rows and do not load restricted decision notes. The operations UI loads the first page, appends the next page without duplicate rows, preserves the active filter, and exposes named table columns and native keyboard-accessible loading controls. Mobile operations remains read-only for the same reviewer who receives controls at desktop width.

The hardening deliberately extracted only the publication-snapshot resolver, public projection mapper boundary, review queue cursor/query service, operations queue/table/pagination components, and a tiny latest-request fence used by seller publication polling. Seller listing and review-history queries select only the governed notice and publication fields they map; restricted decision notes and reviewer identities are not loaded. `listing-drafts.service.ts`, the review-decision transaction, and `posting-clients.tsx` remain intact because their current transactional or stateful flows are cohesive; the draft service now exposes narrow legacy-draft and seller-lifecycle entry points over the same transaction implementation rather than duplicating it.

The clean-install verification uses these exact PowerShell commands with a disposable local database:

```powershell
$env:DATABASE_URL = "postgresql://kroybikroy:kroybikroy_dev@localhost:55432/kroybikroy_slice31_clean?schema=public"
docker compose exec -T postgres createdb -U kroybikroy kroybikroy_slice31_clean
pnpm db:migrate
pnpm db:seed
pnpm db:seed:verify
docker compose exec -T postgres dropdb --force -U kroybikroy kroybikroy_slice31_clean
```

The upgrade verification checks out the exact pre-hardening head into a detached disposable worktree, migrates and seeds that database there, creates reviewed-publication/revision/rejection/pending-outbox representatives with the pre-hardening API suite, and then applies the current migrations:

```powershell
$legacyRoot = Join-Path (Split-Path (Get-Location) -Parent) "KroyBikroy-slice31-upgrade-exact"
git worktree add --detach $legacyRoot d168ef006f877978b6fcfc9b37b831973ee006e6
$env:DATABASE_URL = "postgresql://kroybikroy:kroybikroy_dev@localhost:55432/kroybikroy_slice31_upgrade?schema=public"
$env:NEXT_PUBLIC_API_URL = "http://localhost:4000/api/v1"
$env:REDIS_URL = "redis://localhost:6379"
docker compose exec -T postgres createdb -U kroybikroy kroybikroy_slice31_upgrade
Push-Location $legacyRoot
$env:CI = "true"
pnpm install --offline --frozen-lockfile
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm exec vitest run apps/api/test/listing-review-api.test.ts
Pop-Location
pnpm db:generate
pnpm db:migrate
pnpm db:seed:verify
docker compose exec -T postgres dropdb --force -U kroybikroy kroybikroy_slice31_upgrade
git worktree remove --force $legacyRoot
if (Test-Path -LiteralPath $legacyRoot) {
  [System.IO.Directory]::Delete("\\?\$legacyRoot", $true)
}
```

Run cleanup commands from the repository root and only after confirming that the disposable database and worktree names match the commands above.

## Security and lifecycle guarantees

- Bangladesh phones are normalized on the server; OTP challenges are hashed, short-lived, single-use, attempt-limited, and resend-limited.
- Session tokens are cryptographically random. Only their hashes are stored; raw values exist only in `HttpOnly`, `SameSite=Lax` cookies (`Secure` in production).
- Sessions expire and can be inspected, revoked, or signed out. Authentication tokens are never stored in browser local storage.
- A user-created listing has exactly one database-enforced acting owner: an individual user or an organisation represented by an active authorised member.
- Each material save and submission writes an immutable, category-version-pinned `ListingVersion`.
- Submission and resubmission atomically create an immutable `SUBMISSION` version and exactly one queued review case bound to that version.
- Seller transitions are `DRAFT -> SUBMITTED`, `NEEDS_REVISION -> NEEDS_REVISION` on revision saves, and `NEEDS_REVISION -> SUBMITTED` on resubmission. Reviewer transitions are `SUBMITTED -> IN_REVIEW`, then `IN_REVIEW -> NEEDS_REVISION | REJECTED | PUBLISHED`. Only `DRAFT` and `NEEDS_REVISION` are editable by their valid owner context.
- Review cases use a separate state machine: `QUEUED -> CLAIMED -> IN_REVIEW -> NEEDS_REVISION | APPROVED | REJECTED`, with bounded release `CLAIMED -> QUEUED`; case status never substitutes for listing status.
- Case claims use an optimistic compare-and-set. Only the assigned active reviewer can start or decide; reviewers cannot act on their own individual listing or an organisation listing where they hold membership.
- Decisions are append-only and select an active, outcome-matching governed reason. Seller history omits reviewer identity and restricted internal notes.
- Approval is the only path to `PUBLISHED`. Seller endpoints accept no lifecycle status and can never publish directly.
- The approval transaction emits `listing.published.v1`; the worker creates the public-safe search projection from the exact reviewed submission snapshot and binding. Public search and detail remain unavailable until that exact current projection succeeds.
- Every non-public state is excluded from public search. A stale projection is removed when the authoritative state or active public references are no longer eligible.

## Historical Slice 3 exclusions

Messaging was an intentional Slice 3 exclusion and is now implemented by Slice 4 within the participant-only boundary documented above. The remaining exclusions still apply unless the Slice 4 contract explicitly says otherwise.

Media upload, evidence/document submission, verification, trust badges, invitations, billing, payments, appeals, policy-configuration screens, property-specific expansion, private exact addresses, exact coordinates, real contact information, seller editing after publication, and listing closure are not implemented. Preview and public display use the existing category demonstration illustration and state that media remains excluded.
