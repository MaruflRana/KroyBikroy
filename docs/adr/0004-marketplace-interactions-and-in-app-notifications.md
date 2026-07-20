# ADR 0004: Marketplace interactions and in-app notifications

- Status: Accepted
- Date: 2026-07-21
- Scope: Slice 4 saved listings, contextual requests, conversations, requirements, seller leads, and notifications

## Context

The public marketplace and controlled publication path now provide current public-safe listing projections and immutable approval bindings. Slice 4 must let authenticated demand users save listings, create category-appropriate requests and requirements, exchange private messages with authorised sellers, and receive in-app notifications. The implementation must preserve exact publication context, organisation revocation, private DTO boundaries, optimistic concurrency, idempotency, and worker recovery without activating later vertical, trust, evidence, payment, or external communication systems.

## Decision

Use focused relational aggregates inside the existing modular monolith. `SavedListing` is user-scoped. `InteractionRequest` is the authoritative lifecycle aggregate and pins a safe public snapshot plus the exact Slice 3 publication tuple for user-created listings. Seeded listings use an explicit version-based compatibility path and do not receive invented review history.

Each request owns exactly one `Conversation` and two immutable `ConversationParty` rows. A locked conversation sequence gives messages deterministic order. Read state is per user, while access is party-based: requester access is direct; individual seller access requires the owner user; organisation access requires a currently active `OWNER` or `POSTER` membership on every request. Revocation therefore removes access immediately, and operations roles gain no implicit access.

Use `CategoryInteractionPolicy` as versioned typed configuration attached to `CategoryVersion`. Both API validation and web actions consume the same policy. Use signed, versioned keyset cursors for private feeds. Reject own-listing saves and requests because no approved self-interaction UX exists.

Use `RequirementPost` with `PRIVATE` default visibility and a pinned category version. Matching-seller reads are never public and require current public-ready inventory in the same category and configured location scope. Return only minimum lead context and no direct-message action.

Use the existing transactional outbox as the notification handoff. The worker creates provider-neutral `NotificationIntent` and `NotificationDeliveryAttempt` records plus the `NotificationInboxItem`; only `IN_APP` is active. Unique recipient/event constraints, outbox claim fencing, and atomic inbox/attempt writes make delivery retryable and duplicate-safe. Business success never depends on notification delivery.

## Consequences

- Listing unpublication blocks new saves/requests but preserves saved tombstones and participant-safe request/message history.
- Request transitions are append-only, actor-attributed, optimistic, and terminal-state safe.
- Message bodies stay only in the authorised message table and response DTO; they do not enter logs, audit, analytics, outbox, or notification metadata.
- Organisation unread state is per member while conversation participation remains organisation-scoped.
- Requirement visibility cannot be inferred from a draft, submitted, rejected, revision, stale, or mismatched listing.
- External email, SMS, push, delivery receipts, and provider success remain inactive behind the provider-neutral intent boundary.
- PostgreSQL remains authoritative; Redis/BullMQ transports retryable work and can be rebuilt from pending outbox state.

## Rejected alternatives

- A single interactions service: mixes unrelated authorization/privacy rules and creates an unreviewable transaction surface.
- Client-side category/request mapping: permits drift and invalid request fabrication.
- Mutable listing data as request context: rewrites historical meaning after review or republication.
- Direct synchronous inbox/vendor fan-out: couples authoritative commands to delivery availability.
- Public requirement pages: violates the private/matching-seller visibility contract.
- Event sourcing: redesigns the approved persistence architecture without Slice 4 acceptance value.
