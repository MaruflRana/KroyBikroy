# KroyBikroy Account Access and Guided Listing Drafts Design

## Decision authority

This design implements Slice 2 under the approved G1 Head Acceptance Definition, G2 Policy Lock, G3 Experience Lock, G4 Technical Lock, and G5 Delivery Authorisation. The current repository at verified baseline `63e2efc2581d4b6a32e0a8aaa7c64136960a6048` is the immediate architectural and visual baseline. This slice activates only account access, role-aware onboarding, owned listing drafts, submission, and the bounded seller workspace; it does not activate publication, moderation, verification, media/evidence upload, messaging, payments, or later slices.

## Considered approaches

### Selected: extend the Listing aggregate

Use the existing `Listing` record for `DRAFT`, `SUBMITTED`, and seeded `PUBLISHED` states. Add explicit origin and mutually exclusive owner references, make fields that are not known during early draft steps nullable, bind the draft to one active `CategoryVersion`, and append a `ListingVersion` snapshot on creation, every material save, and submission. This preserves one lifecycle, one authorization boundary, one optimistic version, and one future review path.

### Rejected: separate ListingDraft aggregate

A dedicated draft table would make early-step nullability simpler, but submission would need a second aggregate creation transaction and duplicated validation, idempotency, ownership, and version-history rules. It also increases the risk that preview differs from the eventual listing representation.

### Rejected: browser-owned draft with final API creation

Keeping draft state only in the browser would reduce database work, but fails the approved autosave/resume, cross-device recovery, ownership, audit, concurrency, and immutable submission requirements. It would also encourage local authentication or private-draft storage, which is outside the privacy lock.

## Architecture and module boundaries

The existing TypeScript modular monolith remains unchanged in shape:

- `packages/domain` owns pure Bangladesh-phone normalization, category-schema parsing/validation, session-cookie policy, and draft transition rules.
- `packages/contracts` owns explicit transport DTOs for authentication, account, organization, private listing drafts, seller listings, and stable error envelopes. It remains Prisma-free.
- `packages/config` validates OTP mode, acceptance-only code presence, OTP hashing secret, web origin, cookie name, and lifetimes. Acceptance mode is rejected whenever `NODE_ENV=production`; no OTP or secret has a default value.
- `apps/api` adds `auth`, `account`, `organizations`, `listing-drafts`, `seller`, `audit`, and security guard boundaries. Controllers never return Prisma records.
- `apps/web` adds the approved App Router screens. Personalized server components forward the incoming cookie to private GET endpoints; interactive client islands send `credentials: include`, the CSRF header, and no local-storage auth token.
- `apps/worker` polls the PostgreSQL outbox and processes listing lifecycle projection events idempotently. Redis/BullMQ remains available for future delivery scheduling but is not authoritative.
- PostgreSQL owns accounts, identities, challenges, sessions, organizations, memberships, listings, versions, idempotency records, audit events, outbox events, and search projections.

## Authentication and session flow

1. `POST /api/v1/auth/otp/challenges` normalizes a Bangladesh mobile number to `+8801XXXXXXXXX`, applies request/resend limits, creates a five-minute challenge, hashes the configured acceptance code with a server-only HMAC secret and challenge ID, and returns only challenge ID, expiry, and retry timing.
2. The acceptance adapter is usable only when `AUTH_OTP_MODE=acceptance`, `ACCEPTANCE_OTP_CODE` is non-empty, `AUTH_OTP_HASH_SECRET` is non-empty, and `NODE_ENV` is not production. Disabled mode returns an honest temporary-unavailable error. No provider integration is added.
3. `POST /api/v1/auth/otp/verifications` locks and verifies an unconsumed challenge, increments failed attempts, rejects expired/invalidated/exhausted challenges, consumes it exactly once, creates or finds `PhoneIdentity`/`UserAccount`, revokes any supplied pre-auth session, and creates a fresh session.
4. The session token is 32 random bytes. Only its SHA-256 hash is stored. The raw token is sent in an `HttpOnly`, `SameSite=Lax`, explicit-expiry cookie, `Secure` in production. A separate random CSRF value is stored hashed and sent in a readable `SameSite=Lax` cookie.
5. Authenticated mutations require an allowed `Origin`, matching CSRF header/cookie, valid unrevoked/unexpired session, role permission, resource ownership or authorized membership, and valid resource state. This is enforced server-side even when UI actions are absent.
6. Users can inspect active sessions, revoke a named session, revoke the current session, sign out, and observe immediate denial after revocation.

OTP values, raw session tokens, CSRF tokens, full phone values, hashes, private draft content, and exact locations are excluded from normal logs, API errors, analytics, audit metadata, and rendered HTML. Audit events use object IDs and outcome classes only.

## Account and organization model

`UserAccount` has an onboarding state and one non-privileged account path: individual account, individual seller, or professional member. Public/operations roles are not accepted by account DTOs and no normal-user endpoint writes privileged role data.

`PhoneIdentity` stores the restricted canonical phone and verification time. `Organization` is synthetic/demonstration-classified. `OrganizationMembership` uses bounded roles `OWNER`, `POSTER`, and `VIEWER` plus active state; only `OWNER` and `POSTER` may post. Professional onboarding can create a demonstration organization or select a controlled pre-seeded active membership. Invitations, billing, staff hierarchy, admin onboarding, and privileged operational accounts are absent.

## Listing ownership, lifecycle, and versions

`Listing.origin` distinguishes stable seeded public records from user-created acceptance records. A database check enforces:

- seeded listings have neither user nor organization owner;
- user-created listings have exactly one of `ownerUserId` or `ownerOrganizationId`;
- organization drafts retain `createdByUserId` and require active posting membership for every read/write.

Only these new transitions are exposed: `DRAFT -> SUBMITTED`. `SUBMITTED` is read-only. No user DTO or endpoint accepts `PUBLISHED`; existing seed publication remains unchanged. Public detail and search continue to require `PUBLISHED` source state and active configuration. The submission worker deletes a search projection for every non-public lifecycle event, so a stale projection cannot leak a draft or submitted listing.

Each material mutation increments `Listing.version` through a compare-and-swap update and appends a `ListingVersion` containing the lifecycle state, category version ID, category schema version, owner context, and reconstruction-safe public-field snapshot. A stale `expectedVersion` returns HTTP 409 with the existing stable envelope and `currentVersion`. Submission is a serializable transaction that updates the listing, appends the immutable snapshot, audit event, transactional outbox event, and idempotency result together.

## Category-authoritative validation

`CategoryVersion.publicAttributeSchema` is formalized as a bounded JSON schema with a schema format version and fields containing stable ID, supported type (`string`, `number`, `boolean`, or `enum`), localized labels, required flag, public flag, allowed enum values, string lengths, and numeric bounds where applicable. Draft creation binds the active `CategoryVersion`; later saves always validate against that stored version, even if a newer version becomes active.

The server rejects inactive categories, unsupported listing modes, unknown attributes, wrong primitive types, enum values outside the allowlist, invalid numbers/lengths, inactive locations, and unknown request fields. The client receives a transport-safe `postingFields` projection rather than the raw stored schema. No EAV tables are introduced.

## Idempotency, audit, and outbox

`IdempotencyRecord` is keyed by actor, command scope, and client key, with a request digest and stored safe response. Reuse with different command content returns 409. Draft creation and submission require idempotency keys; retries return the original resource.

`AuditEvent` has append-only application interfaces for OTP request/outcome, session create/revoke, onboarding completion, and draft create/update/submit. Metadata contains only safe identifiers, account-path/result classes, versions, and owner-context type.

`OutboxEvent` is inserted in the same transaction as submission. The worker claims pending events with database locking, deletes any search document when source state is not `PUBLISHED`, records processing outcome, and retries safely with bounded attempt metadata. Replaying the same event or processing a later already-non-public state is harmless.

## Browser experience and routes

The G3 navy/teal/gold tokens, 4px spacing scale, bilingual structure, 48px targets, demo disclosure, public shell, and mobile bottom navigation remain. New routes are:

- `/sign-in`, `/verify-phone`, `/onboarding`
- `/account`, `/account/security`
- `/post`, `/post/new`, `/post/[draftId]`, `/post/[draftId]/preview`
- `/seller`, `/seller/listings`, `/seller/listings/[id]`

Unauthenticated account/post routes redirect to sign-in with a safe return path. Un-onboarded sellers redirect to onboarding. The posting flow chooses intent and active compatible category, creates the owned draft, collects approved title/description, price/period, schema-driven public attributes, and active canonical public location, autosaves with visible saving/saved/error/conflict states, resumes from the draft list, renders the exact public-safe preview, submits once, and displays the submitted record in the seller workspace.

No exact address, coordinates, phone/contact field, evidence, upload control, or dead media action is rendered. Preview uses the existing category demonstration illustration and explicitly says media is outside this slice. English and Bangla labels never expose internal enum names. `Messages` remains the honest unavailable boundary.

## Error and recovery behavior

Boundary validation maps to field-specific stable error keys. Authentication failures do not reveal account existence. Private-resource absence and cross-owner access return concealed 404/403 behavior without content. Expired sessions preserve only non-sensitive browser form state and redirect to sign-in. Autosave retries remain explicit; conflicts stop writes and offer refresh/reload rather than silently merging a newer draft. Submission retries return the original submitted resource.

## Test and verification strategy

Tests are written before production behavior and exercised red-green-refactor. Pure tests cover phone/config/schema/cookie rules. API integration tests use PostgreSQL for OTP lifecycle, session cookies/revocation, origin/CSRF, onboarding, membership authority, ownership denial, category/location validation, idempotency, optimistic concurrency, immutable snapshots, submission atomicity, audit privacy, and public invisibility. Worker tests process real outbox rows and assert no projection for `SUBMITTED`. Playwright covers English individual seller sign-in/onboarding, property-rent creation, autosave/leave/resume/preview/submit/workspace, Bangla critical labels, mobile navigation, and public-search invisibility.

Required full commands and named focused tests are rerun from the repository root before any completion claim. The source DOCX/PDF files, `.env`, OTP values, raw tokens, test reports, browser traces, screenshots, and generated build output remain untracked.

## Self-review

- No placeholder, unsupported trust state, user publication path, fake upload, or next-slice feature is introduced.
- Every account and listing write has server-side session, CSRF/origin, role, owner/membership, state, validation, and audit handling.
- Existing eight seeded public listings and public DTO/search behavior remain compatible.
- Category changes cannot silently reinterpret a stored draft or submitted version.
- `DRAFT` and `SUBMITTED` remain private in source queries and projections.
- The design contains no secret values, undecided implementation placeholders, or contradiction with G1-G5.
