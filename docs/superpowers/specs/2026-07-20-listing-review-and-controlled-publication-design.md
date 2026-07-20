# KroyBikroy Listing Review and Controlled Publication Design

## Decision authority

This design implements Slice 3 on repository baseline `464dafe92ead31899b626d78639ccfdabe7d7694`. Authority is applied in the approved order G5, G4, G3, G2, G1, then the planning pack and blueprint. The current public marketplace and Slice 2 account, session, ownership, draft, immutable-version, idempotency, audit, outbox, seed, and privacy behavior remain the immediate implementation baseline.

This slice activates listing review, revision requests, rejection, reviewer approval, asynchronous public projection, and the associated seller and operations screens. It does not activate verification, evidence or media upload, messaging, payments, appeals, configurable policy administration, property-specific workflows, trust badges, or public-launch claims.

## Considered approaches

### Selected: explicit review aggregate bound to immutable listing versions

Add `ListingReviewCase`, `ListingReviewDecision`, `ListingReviewReasonDefinition`, and `OperationalRoleAssignment` as focused relational models. A case points to exactly one immutable `SUBMISSION` `ListingVersion`; a decision repeats that exact version reference and is append-only. The listing and case have separate state machines. Seller mutations remain in the listing-draft boundary, while operations review commands live in a new review module.

Approval changes the authoritative listing to `PUBLISHED` and appends a `REVIEW_APPROVAL` version in one PostgreSQL transaction, but does not synchronously create a public projection. The transaction writes `listing.published.v1`; the existing leased outbox worker reads the reviewed snapshot and creates the public-safe projection. Public search and detail both require the completed projection.

This approach best preserves the locked separation of concerns, exact-version decision evidence, historical cycles, controlled publication, and asynchronous projection contract.

### Rejected: mutable review fields on `Listing`

Adding assigned reviewer, reason, decision, and notes directly to `Listing` would make the first cycle small, but would overwrite prior cycles, blur seller and review state, weaken exact submission-version binding, and risk leaking operational data through existing listing queries.

### Rejected: a generic verification/moderation case system

A broad case engine could eventually cover verification, moderation, reports, appeals, evidence, and policy configuration. It would cross the explicit Slice 3 boundary and require abstractions and permissions whose accepted behavior belongs to later slices. The listing-review model remains intentionally focused while retaining stable relational boundaries that a later operations platform can compose.

## Domain and state machines

The seller-visible listing lifecycle is extended additively with `NEEDS_REVISION`:

- Seller: `DRAFT -> SUBMITTED`, `NEEDS_REVISION -> NEEDS_REVISION` on persisted revision saves, and `NEEDS_REVISION -> SUBMITTED` on resubmission.
- Reviewer: `SUBMITTED -> IN_REVIEW`, then `IN_REVIEW -> NEEDS_REVISION | REJECTED | PUBLISHED`.
- `DRAFT` and `NEEDS_REVISION` are owner-editable. `SUBMITTED`, `IN_REVIEW`, `REJECTED`, and `PUBLISHED` are owner-readable but read-only.
- No seller DTO accepts status, publication timestamps, reviewer fields, or publication input.
- Existing seeded `PUBLISHED` listings remain valid and unchanged.

The review-case lifecycle is separate:

- `QUEUED -> CLAIMED -> IN_REVIEW -> NEEDS_REVISION | APPROVED | REJECTED`.
- `CLAIMED -> QUEUED` is the bounded release transition in this slice.
- Claim, start, release, and decision require the exact expected case version.
- A case is unique for its submission version and its listing/cycle pair.
- Completed cases and decisions never reopen or mutate.

Pure domain functions define both transition matrices, outcome/reason compatibility, internal-note requirements, and reviewer eligibility inputs. API services still re-check all database authority inside the material transaction.

## Relational review model

`ListingReviewCase` stores the listing, exact submission-version ID, cycle number, case status, assigned reviewer, claimed/started/completed timestamps, optimistic `version`, and timestamps. It has a unique submission-version constraint and a unique `(listingId, cycleNumber)` constraint.

`ListingReviewDecision` stores the case, reviewed submission-version ID, outcome, governed reason-definition ID, reviewer ID, copied English and Bangla user notices, restricted internal note, decision timestamp, policy/checklist version, and resulting immutable listing-version ID. A unique case constraint enforces one terminal decision. Rows are append-only by service contract and database privilege assumptions.

`ListingReviewReasonDefinition` stores stable code, version, applicable outcome, localized title and user explanation, internal-note requirement, active/effective/retired state, and timestamps. Review commands accept only a reason code and optional restricted note; user notices are copied from the active definition so later definition versions cannot rewrite history.

`OperationalRoleAssignment` relates a user to `LISTING_REVIEWER` or `OPERATIONS_LEAD` independently of account path and organization membership. Active status plus optional revocation time is checked in every operations read and write. No public or account endpoint creates or modifies operational assignments.

`ListingVersionKind` gains `REVISION_SAVE`, `REVIEW_APPROVAL`, and `REVIEW_REJECTION`. Revision decisions preserve the original submission without fabricating a content version. Approval and rejection append a resulting history version whose snapshot identifies the exact reviewed submission and governed decision while retaining reconstruction-safe listing content.

## Submission and resubmission transaction

Initial submission and resubmission use one command path with actor-scoped idempotency and optimistic listing version checks. In one transaction the API:

1. locks and validates owner or active organization posting authority;
2. validates active category/location and the pinned public attribute schema;
3. compare-and-swaps `DRAFT` or `NEEDS_REVISION` to `SUBMITTED` with a new aggregate version;
4. creates the immutable `SUBMISSION` version;
5. computes the next cycle and creates exactly one `QUEUED` review case bound to that version;
6. appends `REVIEW_CASE_CREATED` plus `LISTING_SUBMITTED` or `LISTING_RESUBMITTED` audit events;
7. stores the safe idempotency result;
8. writes a version-scoped listing-submitted outbox event; and
9. deletes any stale search projection inside the authoritative transaction.

The outbox aggregate ID includes the immutable submission-version ID so later cycles do not conflict with the existing `(aggregateId, eventType)` uniqueness rule. Same-key/same-payload retries return the stored result; same-key/different-payload returns a stable 409.

## Operations authorization and review flow

Operations endpoints require the existing server session and, for mutations, Origin and CSRF protection. The review service resolves an active operational assignment for every request. A revoked assignment loses access immediately.

Reviewers and operations leads may inspect the queue. Claim uses compare-and-swap on `QUEUED` and the expected case version; only one reviewer wins. The service denies a reviewer when the listing is individually owned by that user or is organization-owned by any organization where the reviewer has a membership. Eligibility is checked again at decision time.

Start is allowed only to the assigned active reviewer. It atomically changes `CLAIMED -> IN_REVIEW` and `Listing.SUBMITTED -> Listing.IN_REVIEW`. Release is allowed only for a claimed case; it clears assignment and returns the case to `QUEUED` without changing listing content or state. This slice does not implement an in-review reassignment UI.

A decision requires the assigned active reviewer, expected case version, exact reviewed submission-version ID, one active governed reason compatible with the requested outcome, and a restricted note when the reason requires it. The reviewer cannot submit public wording or listing fields. A unique decision plus compare-and-swap terminal transition prevents double decisions. Idempotency replays return the original safe result; a second outcome with the same or another key conflicts.

## Revision and rejection

A revision request records the immutable decision, copies the governed user notice, closes the case as `NEEDS_REVISION`, changes the listing to `NEEDS_REVISION`, removes any stale public projection, and appends audit/outbox records. The owner sees the notice and cycle history but never reviewer identity or internal note. Revision saves use the existing owner/organization authority and optimistic version pattern and append `REVISION_SAVE`; preview reads the persisted revised aggregate. Resubmission creates a new immutable submission, case, and cycle.

Rejection records the immutable decision, appends `REVIEW_REJECTION`, closes the case, changes the listing to `REJECTED`, removes any stale projection, and exposes only the governed notice and an honest appeal-unavailable statement to the owner. Rejected listings are not editable or resubmittable in this slice.

## Approval and public projection

Approval is the only user-created path from `IN_REVIEW` to `PUBLISHED`. In one transaction the API rechecks the active role, assignment, reviewer conflict, expected case version, exact submission-version binding, listing state, and active category/location. It then records the approved decision, closes the case, sets `publishedAt` and `freshnessAt`, increments the listing version, creates `REVIEW_APPROVAL`, appends safe audit events, stores the idempotency result, and writes `listing.published.v1`.

No search document is created in the HTTP transaction. The outbox worker claims with the existing attempt-count fencing, reloads the event and authoritative review/approval records, verifies the listing is still `PUBLISHED` and category/location remain active, and maps only allowlisted fields from the exact reviewed submission snapshot. It upserts one `ListingSearchDocument` with the current publication version and appends `PUBLIC_PROJECTION_CREATED`; duplicate processing is idempotent. If authoritative state is not public, the worker deletes the projection and appends `PUBLIC_PROJECTION_REMOVED` only when a row was actually removed.

Public search requires a `PUBLISHED` search document and active source relations. Public detail additionally requires that a matching completed search document exists for the listing's current publication version. The seller DTO reports `PREPARING_PUBLICATION` while the listing is approved but the projection is absent, and `PUBLISHED` only after the projection exists. No fake success is shown.

## Transport contracts and privacy

Focused DTOs are Prisma-free:

- `SellerListingDto` extends the private listing view to all Slice 3 states and includes current permitted action, projection status, latest governed user notice, and review-cycle summaries.
- `SellerReviewHistoryDto` contains cycle, case outcome, timestamps, reason code/title/explanation, and current status, but no case ID, reviewer ID, internal note, audit metadata, or policy internals.
- `ListingReviewQueueDto` and `ListingReviewCaseDto` include only operations-authorized exact submitted snapshot, case concurrency, assignment state, governed reasons, safe owner type, and history.
- `ListingReviewDecisionDto` excludes restricted notes from seller responses; operations responses may show the note only within the assigned/authorized case boundary.

Public DTOs stay unchanged. The projection and public listing mapper exclude phone/OTP/session/CSRF data, owner IDs, memberships, reviewer identity, case/decision identifiers, reasons, internal notes, exact private location, evidence, idempotency, outbox, and audit data. Approval adds no verification, authenticity, safety, ownership, or guarantee badge.

## API and browser surfaces

Seller API:

- existing `GET /api/v1/seller/listings` and `GET /api/v1/seller/listings/:id` return all owner-visible Slice 3 states;
- `GET /api/v1/seller/listings/:id/review-history` returns privacy-safe cycle history;
- existing update supports `NEEDS_REVISION` with `REVISION_SAVE` history;
- `POST /api/v1/listing-drafts/:id/resubmit` is explicit and idempotent.

Operations API:

- `GET /api/v1/ops/listing-reviews`
- `GET /api/v1/ops/listing-reviews/:caseId`
- `POST /api/v1/ops/listing-reviews/:caseId/claim`
- `POST /api/v1/ops/listing-reviews/:caseId/release`
- `POST /api/v1/ops/listing-reviews/:caseId/start`
- `POST /api/v1/ops/listing-reviews/:caseId/decisions`

The web adds a distinct `/ops`, `/ops/listing-reviews`, and `/ops/listing-reviews/[caseId]` shell with demonstration label, active role, filters, exact submitted snapshot, claim/start controls, governed reason selection, restricted note, bilingual notice preview, confirmation, and timeline. Review content is never editable. On mobile the case remains readable and decision controls are replaced with an explicit desktop-required notice.

Seller routes retain the current shell and add focused status/history components. `DRAFT` and `NEEDS_REVISION` link to edit/preview; `SUBMITTED` and `IN_REVIEW` are read-only; `REJECTED` shows governed reason and unavailable appeal; approved-without-projection shows bilingual preparation text; completed publication links to public detail.

## Audit, idempotency, and errors

Append-only audits cover the requested Slice 3 event dictionary. Metadata contains only safe IDs, role, reason code, cycle, aggregate/case/submission versions, outcome, and projection result. Full listing payloads, full internal notes, phone values, tokens, exact location, and secrets are prohibited.

Claim, start, release, decision, and resubmission use actor/command/key uniqueness and stored safe results. Material state predicates return stable HTTP 409 errors with current version where safe. Unauthorized private case lookup is concealed where object-level disclosure would leak information; role-level route denial uses the stable 403 envelope. Access-denied audits do not expose the case snapshot.

## Migration and seed strategy

Two additive migrations are used. The first adds enum values, review enums/tables/relations/indexes, and version-scoped outbox/idempotency support; the second safely backfills a queued case for any pre-Slice 3 user-created `SUBMITTED` listing by binding it to its exact existing `SUBMISSION` version. No merged migration is edited. PostgreSQL constraints enforce exact submission uniqueness, cycle uniqueness, one decision per case, and reason version uniqueness.

Seed adds nine version-1 governed reason definitions, one credential-free synthetic reviewer account, one credential-free synthetic operations-lead account, their dedicated role assignments, and synthetic phone identities used only to locate those accounts through the existing acceptance OTP adapter. It stores no OTP, password, session, token, real identity, document, address, or raw private data. Upserts are additive and do not rewrite decisions, cases, user-created listings, or unrelated assignments.

The existing eight seeded public listings, three synthetic account paths, and demonstration organization remain intact. Seed-preservation verification gains sentinel review/listing records and confirms reruns leave them unchanged.

## Test strategy

Every behavior begins with a focused failing test and a verified red result. Pure domain tests cover transition matrices, governed reason/outcome validation, and eligibility. Schema tests cover additive enum/model/constraint expectations. API integration tests cover case creation, idempotency, exact version binding, role revocation, self/organization review denial, atomic claims, assignment, release, start, decisions, internal-note privacy, revision history, resubmission cycles, rejection privacy, approval atomicity, and seller direct-publication denial. Worker tests cover leased retry/fencing, snapshot mapping, privacy, duplicate events, stale state removal, and publication visibility.

Playwright uses the existing deterministic acceptance OTP adapter, single worker, hydration/navigation waits, synthetic data, and exact accessible names. It implements the requested revision, approval, rejection, security, Bangla, desktop operations, and mobile seller/read-only-operations journeys.

Full verification includes install, Docker configuration and startup, migrations, seed and preservation verification, lint, typecheck, all tests, E2E, build, format, diff whitespace, focused named tests, clean migration, current-main upgrade migration, migration audit, secret/forbidden-artifact scan, planning-source audit, independent diff review, and GitHub CI status.

## Self-review

- The listing and review state machines are explicit and cannot be client-forged.
- Every decision is bound twice to the exact immutable submitted version.
- Reviewers cannot edit content or issue free-text public wording.
- Seller publication is impossible; approval is the only user-created publication path.
- Public detail is not visible in the projection-processing gap.
- Revision preserves earlier submissions, cases, decisions, and notices.
- No verification, evidence, messaging, payment, appeal, property expansion, or policy-admin screen is introduced.
- All source binaries remain local and unchanged.
