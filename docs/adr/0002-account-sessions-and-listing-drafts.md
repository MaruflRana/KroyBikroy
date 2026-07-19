# ADR 0002: Server sessions and owned listing drafts

- Status: Accepted
- Date: 2026-07-19
- Scope: Slice 2 account access and guided listing drafts

## Context

The existing platform exposed only synthetic `PUBLISHED` marketplace records. Slice 2 requires real authenticated seller commands while preserving public behavior, privacy boundaries, PostgreSQL authority, configurable category versions, and the rule that submission is not publication.

## Decisions

### Server-managed sessions

Phone verification creates a cryptographically random session token and a separate CSRF token. PostgreSQL stores only SHA-256 hashes. The browser receives the raw session token in an expiring `HttpOnly`, `SameSite=Lax` cookie that is `Secure` in production. Authenticated mutations require the configured origin plus the session-bound double-submit CSRF value. Sessions are individually inspectable and revocable.

### Deterministic OTP adapter boundary

The adapter is disabled unless `AUTH_OTP_MODE=acceptance` is explicit and both local-only values are present. Configuration rejects this mode in production. OTP values are HMAC-hashed with challenge context, expire, are single-use, and have attempt/resend limits. Values are excluded from transport responses, audit metadata, and observability output. A real SMS adapter remains outside this slice.

### Listing ownership

The existing `Listing` remains the aggregate. Seeded public listings are ownerless with `origin=SEEDED`; every `USER_CREATED` listing has a PostgreSQL check constraint requiring exactly one owner context (`ownerUserId` XOR `ownerOrganizationId`) and a creating user. Organisation mutations additionally require an active `OWNER` or `POSTER` membership. Private lookups conceal cross-account records.

### Optimistic concurrency and immutable history

Draft clients send `expectedVersion`. Updates use an atomic version predicate, increment the aggregate version, and return HTTP `409` with `currentVersion` on conflict. Every creation, material save, and submission creates a `ListingVersion` JSON snapshot pinned to the selected `CategoryVersion`; later category changes cannot reinterpret history.

### Idempotent commands

Draft creation and submission require an idempotency key scoped to the authenticated user and command. The stored request hash prevents key reuse with a different payload, and the stored transport-safe result makes retries deterministic.

### Transactional outbox

The `DRAFT` to `SUBMITTED` transaction writes the listing state, immutable submission version, append-only audit event, idempotency result, and `OutboxEvent` together. The worker polls PostgreSQL, claims events atomically, retries failures with bounded backoff, and processes events idempotently. For any non-public authoritative state it deletes a stray search projection. Redis/BullMQ may transport projection work but never stores authoritative business state.

## Consequences

`DRAFT` and `SUBMITTED` are private, owner-scoped, and absent from public search. Submitted content is read-only, and no user command transitions to `PUBLISHED`. PostgreSQL gains explicit account, organisation, security, history, audit, idempotency, and outbox tables. Public DTOs and the original eight listing projections remain compatible.

Operational review, revision, publication, media, evidence, invitations, messaging, and payments require later authorised slices.

## Rollback

Application rollback can stop issuing new private commands while leaving the additive tables intact. Because the migration makes draft-only listing fields nullable, rolling the schema backward requires first removing user-created drafts and all dependent versions, idempotency records, and outbox events; seeded public rows remain compatible. Outbox consumers are safe to stop and restart because PostgreSQL retains pending events.
