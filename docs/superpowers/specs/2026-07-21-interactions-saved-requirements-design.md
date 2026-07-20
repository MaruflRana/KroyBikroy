# KroyBikroy Interactions, Saved Listings, and Requirements Design

## Decision authority and scope

This design implements Slice 4 from baseline `6553b843038cad337a6e8959f0e82e3efb3bb9bc` on `feature/interactions-saved-requirements`. Authority is applied in the approved order G5, G4, G3, G2, G1, the planning pack, and the blueprint. Slice 3's exact publication tuple, immutable reviewed snapshots, public projection readiness, server session, CSRF/origin, owner/organisation authority, idempotency, audit, and outbox boundaries remain authoritative.

The slice activates saved listings, governed contextual requests, request-owned conversations, plain-text messages, private/matching-seller requirements, seller leads, and in-app notifications. It does not add public phone/email reveal, attachments, media/evidence, verification, moderation, payments, job applications, rental handover/return, property confirmation outcomes, public requirement routes, external notification providers, or another product slice.

## Considered approaches

### Selected: focused relational modules with shared policies

Add focused saved-listing, interaction-request/conversation, requirement, seller-lead, and notification modules. Pure domain helpers own state machines and message/requirement validation. A shared interaction authorization policy derives seller authority from the immutable request owner context and rechecks active organisation membership on every access. PostgreSQL remains authoritative; business writes append safe audit and outbox records atomically, and the worker derives idempotent in-app notification records.

This approach fits the existing modular monolith, makes narrow Prisma selects and privacy review practical, and keeps lifecycle evidence relational and queryable without introducing a second account, listing, audit, idempotency, or event system.

### Rejected: one interactions megaservice

A single controller/service would initially reduce files, but saved records, request transitions, message authorization, requirement matching, seller views, and notification delivery have different ownership and privacy rules. Combining them would make already-sensitive transactions difficult to test and review.

### Rejected: event-sourced interaction platform

An event stream could reconstruct requests, messages, requirements, and notifications, but the approved platform uses PostgreSQL aggregates plus a transactional outbox. Event sourcing would redesign the architecture, complicate current DTOs and migrations, and add no acceptance value in this slice.

## Governed category interaction policy

`CategoryInteractionPolicy` is a versioned record keyed one-to-one to an immutable `CategoryVersion`. It stores typed `InteractionRequestType[]`, whether a requested time is permitted, and active/effective metadata. Seeded version-1 policies are:

- property rent/sale and land: `CONTACT`, `VISIT`;
- mobile/electronics and vehicles: `CONTACT`, `INSPECTION`;
- rental items: `CONTACT`, `RENTAL`;
- services and jobs: `CONTACT`.

Request creation reads the policy through the listing's pinned category version. UI actions consume the same API result; no category/request mapping is duplicated in web code. Existing requests retain the policy/category-version context even if a later category version changes.

## Saved listings

`SavedListing` is unique on `(userId, listingId)`. Save and remove are idempotent and audited. A new save requires a current public-safe search projection whose publication binding is current. Saving an individually owned listing or a listing owned by any active organisation membership of the actor is rejected because no approved buyer UX requires self-saving.

The saved-list response maps a current public listing through the existing public mapper. If it is no longer public/current, the relation remains and the response is an unavailable tombstone containing only saved-record ID, listing ID, saved time, availability, and a removal action. It never reads or returns the mutable listing content, seller, review state, or private owner data. A bounded batch status endpoint supplies saved state for search cards and listing detail without per-card fan-out or changing public DTOs.

## Contextual request aggregate

`InteractionRequest` stores requester user, seller user XOR seller organisation, listing, request type, optional bounded note and requested time range, state, optimistic version, timestamps, pinned category/location context, and a safe immutable public listing context. User-created listings additionally store the approved submission, publication decision, publication version, and numeric projection version, with restrictive composite foreign keys to Slice 3 history. Seeded listings use an explicit null-publication-tuple compatibility path plus their listing/projection version; no review history is fabricated.

Request creation revalidates the current public projection, derives seller identity server-side, rejects individual and organisation self-requests, applies an actor-scoped rate limit, and creates the request, initial transition, one conversation with two parties, audit, idempotency result, and notification outbox event in one transaction.

The lifecycle is:

- `REQUESTED -> PROPOSED | ACCEPTED | DECLINED | CANCELLED | EXPIRED`;
- `PROPOSED -> ACCEPTED | DECLINED | CANCELLED | EXPIRED`.

Only a current authorised seller can propose, accept, or decline a requested lead. Only the requester can accept or decline a seller proposal. The requester can cancel either active state. Every material command locks/reloads the row, requires the expected version, appends an immutable `InteractionRequestTransition`, and writes audit/idempotency/outbox records atomically. Terminal states are readable but immutable. A stale version returns 409 without partial writes.

## Conversation and messages

Every request owns exactly one `Conversation`. Two immutable `ConversationParty` rows represent the requester user and seller user/organisation. Organisation access is not copied into participants: each request rechecks an active `OWNER` or `POSTER` membership, so revocation removes access immediately. Operations roles receive no implicit access.

`ConversationMessage` stores conversation/request/listing references, sender party/user, a per-conversation sequence, trimmed plain text, and time. A locked conversation counter plus unique `(conversationId, sequence)` makes ordering deterministic under concurrency. Message creation is actor-scoped idempotent and rate-limited. Bodies are bounded, never accepted as structured data or HTML, never placed in audit/outbox/notification metadata, and are rendered by React as text. Terminal request conversations remain readable and reject new messages.

`ConversationReadState` is per conversation and user, including individual organisation members, and stores the highest read sequence. Unread counts compare the actor's party with later message parties so messages sent by the same party do not count as unread. Mark-read advances monotonically.

Conversation, message, seller-lead, matching-requirement, and notification feeds use signed, versioned, opaque keyset cursors and bounded page sizes. Authorization precedes cursor parsing for resource-bound endpoints. Invalid signatures, filters, or shapes return the same stable 400 only after authority is established.

## Requirement posts and seller matching

`RequirementPost` stores owner, category and pinned active category version, canonical active location, descendant-scope flag, budget range, currency, optional price period, at least one bounded English/Bangla description, expiry, visibility, state, version, and timestamps. Visibility defaults to `PRIVATE`; lifecycle is `DRAFT -> ACTIVE -> PAUSED -> ACTIVE -> CLOSED`, with `ACTIVE -> EXPIRED`. Only the owner may read or mutate the full record. Draft deletion remains a hard delete because no active history exists; active and later states are retained.

Activation validates category/location activity, unchanged pinned category version, budget ordering, maximum expiry horizon, expected version, and idempotency. The worker processes scheduled requirement-expiry outbox records with claim fencing, compare-and-set state, audit, and an expired-notification event. An approaching-expiry notification is scheduled 24 hours before expiry when that time is still future.

Matching-seller access is a separate minimal DTO. A requirement must be `ACTIVE`, unexpired, and `MATCHING_SELLERS`. The actor must individually own a current public projection or be an active `OWNER`/`POSTER` of the owning organisation. Category IDs must match. With descendant scope enabled, the requirement location must be present in the projection's canonical ancestor path; otherwise the public location must match exactly. Draft/submitted/revision/rejected/stale/non-current inventory never qualifies. The seller DTO contains no owner ID, display name, phone, email, session, direct-message action, or unrelated account data.

## Seller leads

Seller lead queries derive authority from the request's immutable seller context on every request. Individual owners see their leads. Organisation `OWNER` and `POSTER` members see organisation leads while active; `VIEWER` and revoked members do not. List/detail selects include only request type/state/version, safe requester label, immutable public listing context, last activity, unread count, conversation ID, and permitted actions. They never join OTPs, sessions, review notes, reviewer identities, exact addresses, evidence, requirement-owner contact data, or unrelated messages.

## In-app notification boundary

Business transactions emit minimal versioned outbox events. The worker resolves recipients from authoritative request/requirement context, then upserts `NotificationIntent`, `NotificationInboxItem`, and `NotificationDeliveryAttempt` in one transaction. `NotificationChannel` is provider-neutral but only `IN_APP` is active. Unique event/recipient/channel and inbox constraints make retries and multiple workers duplicate-safe. Delivery attempts store channel, state, time, retry number, and safe failure class.

Notification metadata contains IDs, event type, request type/state, and safe listing/category labels only. It excludes message bodies, request/requirement private notes, phone/email, session/CSRF data, exact addresses, evidence, and provider success claims. Inbox unread counts are server-authoritative; read-one and read-all are user-scoped. Notification delivery failure never rolls back the authoritative request/message/requirement command.

## API and web surfaces

The Slice 4 endpoints follow the requested `/api/v1` groups, with an additional bounded `GET /saved-listings/status?listingIds=...` batch contract. All private endpoints require a valid server session; all mutations additionally require Origin/CSRF. Idempotent commands require `Idempotency-Key`; material transitions require `expectedVersion`. Controllers use Prisma-free request/response DTOs and stable error envelopes. OpenAPI documents cookie auth, CSRF, idempotency, conflicts, opaque cursors, and privacy-safe examples.

Web routes are `/account/saved`, `/account/requests`, `/account/requests/[requestId]`, `/account/messages`, `/account/messages/[conversationId]`, `/account/requirements`, `/account/requirements/new`, `/account/requirements/[requirementId]`, `/account/notifications`, `/seller/leads`, `/seller/leads/[requestId]`, and `/seller/requirements`. The former unavailable Messages route redirects to the real account inbox. Public listing detail adds save and the category-policy primary action with sign-in return flow and no phone reveal. Search cards receive batched saved state.

English and Bangla labels are semantically paired. Desktop and mobile layouts include 48-pixel primary targets, keyboard labels, visible focus, full-screen small-mobile forms, non-colour status text, loading/empty/unavailable/conflict/retry states, and no hover-only action. Synthetic interactions remain visibly labelled `Demonstration data`.

## Migration and seed strategy

One additive migration creates the new enums, tables, indexes, checks, and restrictive history/publication foreign keys. It backfills private seller owner context for the eight existing seeded listings without altering their public projection content, then adds the required owner check. No merged migration is edited and no audit/request history cascades.

Deterministic seeds add category policies, synthetic buyer/seller/professional phone identities, individual and organisation listing ownership, saved/request/conversation/message/requirement/notification examples, and safe demonstration labels. No reusable OTP, raw session token, real name, real message, exact address, or contact data is seeded. Seed reruns preserve unrelated and historical rows.

Clean-install verification resets only the local synthetic database and applies all migrations. Upgrade verification builds a database at the eight-migration base, inserts representative old data, applies the Slice 4 migration, and proves the eight public projections and Slice 3 publication bindings are unchanged.

## Test and evidence strategy

Every behavior starts with a focused failing test and observed expected failure. Pure domain tests cover policy, state matrices, text/time/budget validation, and permitted actions. Schema/migration tests cover XOR, uniqueness, immutable history, publication binding, message sequence, budget, and notification constraints. API tests cover all authorization, privacy, idempotency, concurrency, tombstone, cursor, lifecycle, matching, read-state, and narrow-query outcomes. Worker tests cover notification retry/deduplication/fencing and requirement expiry. Playwright covers the complete buyer/seller journey, cross-account denial, private/shared requirements, notifications, Bangla labels, mobile saved/request/message flow, and non-public listing denial.

Final evidence includes install, Docker config/start, clean and upgrade migrations, seed/preservation, lint, typecheck, all tests, E2E, build, format, diff check, focused security/lifecycle tests, migration destructive-SQL audit, staged secret/artifact review, browser-visible evidence, draft PR state, and GitHub CI. Completion is not claimed while any required gate fails.

## Self-review

- No placeholder, undefined state, public phone/email reveal, attachment, verification, moderation, payment, or later-slice behavior is included.
- Request context is pinned to immutable Slice 3 evidence or the explicit seeded compatibility path.
- Organisation authorization is live, role-specific, and rechecked on every lead/conversation/matching query.
- Message bodies are absent from logs, audit, analytics, events, and notification metadata.
- Requirements remain non-public and seller matching depends only on current public-ready inventory.
- Authoritative writes survive worker/provider failure and duplicate processing is constrained.
- Public listing/search DTOs remain free of private interaction data.
