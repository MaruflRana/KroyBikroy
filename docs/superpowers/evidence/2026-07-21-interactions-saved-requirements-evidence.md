# Slice 4 implementation evidence and traceability

Date: 2026-07-21

Branch: `feature/interactions-saved-requirements`

Base: `6553b843038cad337a6e8959f0e82e3efb3bb9bc`

This ledger maps the approved Slice 4 contract to implementation and executable evidence. All public fixtures are synthetic and labelled Demonstration data. It is not a production-readiness claim.

## Capability traceability

| Contract                                                                                                                              | Implementation evidence                                                                                        | Test evidence                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User-scoped saved listings, batch status, owner denial, and unavailable tombstones                                                    | `SavedListingsService`, `SavedListingsController`, `SavedListing`                                              | `interactions-api.test.ts`: save/remove idempotency, user scope, owner denial, unavailable tombstone, non-public denial                                |
| Request creation pinned to the exact public listing, publication, immutable version, seller, policy, and approximate location context | `InteractionRequestsService`, `PublicInteractionContext`, `InteractionRequest`, `InteractionRequestTransition` | request creation/policy tests plus `listing-review-api.test.ts`: exact reviewed version and publication-context pinning                                |
| Request lifecycle with seller-only response, requester-only cancellation, optimistic versioning, and a concurrent single winner       | `InteractionRequestsService`, `SellerLeadsController`                                                          | request transition, cancellation, stale-version, concurrent response, revoked organisation, and cross-seller concealment tests                         |
| Participant-only conversations and ordered plain-text messages                                                                        | `ConversationsService`, `Conversation`, `ConversationParty`, `Message`, `ConversationReadState`                | participant/foreign/revoked access, idempotent send, deterministic sequence, unread/read, invalid body, terminal read-only, and rate-limit tests       |
| Private-by-default requirements with explicitly shared matching-seller visibility                                                     | `RequirementsService`, `RequirementPost`, `CategoryInteractionPolicy`                                          | owner-only lifecycle, validation, private concealment, qualified public-inventory match, location match, revoked authority, and expiry tests           |
| Outbox-driven in-app notifications without message bodies or private notes                                                            | `InteractionNotificationProcessor`, notification services and models                                           | request notification, participant-only message notification, message-body exclusion, requirement expiry, retry, fencing, and single-worker claim tests |
| Signed actor-scoped keyset pagination                                                                                                 | `private-cursor.ts` and paginated services                                                                     | cursor round-trip/tamper/filter/version tests, seller-lead unread boundary, conversation/message/notification pagination tests                         |
| Responsive bilingual authenticated browser journeys                                                                                   | account, seller, listing, search, request, message, requirement, and notification pages/components             | `marketplace-interactions.spec.ts`, inherited posting/publication/public marketplace Playwright tests                                                  |
| Controlled publication remains the only publication path                                                                              | existing review/worker projection plus immutable interaction context                                           | controlled-publication unit/API/browser regressions and the browser-created non-public request denial                                                  |

## Data and migration evidence

The additive migration is `prisma/migrations/20260721030000_marketplace_interactions/migration.sql`. It adds:

- `SavedListing` and `SeededListingSellerContext`;
- `CategoryInteractionPolicy`;
- `InteractionRequest` and immutable transition history;
- `Conversation`, authorised parties, ordered messages, and read state;
- `RequirementPost`;
- notification intent, inbox, and attempt records;
- restrictive foreign keys, uniqueness constraints, and lifecycle/index checks.

No merged migration was edited. A destructive-SQL scan of the new migration found no `DROP TABLE`, `DROP COLUMN`, or `DROP INDEX` statement.

Clean-install proof used a uniquely named temporary PostgreSQL database, applied all nine migrations, seeded the deterministic fixtures, ran the preservation verifier, executed the complete browser matrix, and removed the database in `finally`:

- migrations: 9 applied;
- seed: 8 categories, 15 locations, 8 listings, interaction fixtures, 9 review reasons, and 5 synthetic accounts;
- seed preservation: passed;
- Playwright: 16 passed, 10 explicit project-specific skips, 0 failed.

Upgrade proof used `scripts/verify-slice4-upgrade.ps1` to apply the eight pre-Slice 4 migrations, seed and insert representative legacy user/organisation/review/revision/publication data, apply Slice 4, seed twice, verify, and remove the temporary database:

- pre-upgrade: 5 accounts, 1 organisation, 8 public projections, 8 search documents, 1 reviewed listing, 1 revision version;
- post-upgrade: PASS; representative user listing preserved with 3 versions; 8 seeded public listings and 8 separate seller bindings present.

## API and browser surface

Authenticated APIs under `/api/v1`:

- saved listings: list, batch status, put, and delete;
- interaction requests: create, list, detail, respond, and cancel;
- seller leads: list, detail, and respond;
- conversations: list, detail, messages, append, and read;
- requirements: create, list, detail, update, draft delete, activate, pause, close, and matching-seller list;
- notifications: list, read one, and read all.

Browser routes:

- `/account/saved`;
- `/account/requests` and `/account/requests/[requestId]`;
- `/account/messages` and `/account/messages/[conversationId]`;
- `/account/requirements`, `/account/requirements/new`, and `/account/requirements/[requirementId]`;
- `/account/notifications`;
- `/seller/leads` and `/seller/leads/[requestId]`;
- `/seller/requirements`;
- `/messages`, redirected to the authenticated account inbox.

Search cards batch saved status, public listing detail exposes only policy-permitted actions, and the account/seller hubs link to the new private surfaces.

## Privacy and security evidence

- Session authentication, Origin/CSRF enforcement, actor-scoped idempotency, optimistic versions, server-derived seller identity, and row-count rate limits guard mutations.
- Individual and organisation authority is rechecked at access time; revoked membership fails closed.
- Conversation lookup resolves an authorised party before parsing cursors or returning records.
- Public listing eligibility uses the current exact publication tuple; stale, non-public, own, or unauthorised listings cannot be saved or requested.
- Requirement matching requires current qualifying public inventory and returns no owner/contact action.
- Message bodies and private request notes are absent from audits, outbox payloads, notification metadata, and unexpected-error logs.
- DTOs omit phone, email, exact address, coordinates, reviewer/evidence data, OTPs, sessions, and internal restricted notes.
- Seed and browser fixtures are synthetic; acceptance OTP values and signing secrets remain environment-only.

## Local verification record

| Command or gate                              | Result                                                   |
| -------------------------------------------- | -------------------------------------------------------- |
| `pnpm install --frozen-lockfile`             | Passed; lockfile unchanged                               |
| `docker compose config --quiet`              | Passed                                                   |
| `docker compose up -d`                       | Passed; PostgreSQL and Redis healthy                     |
| `pnpm db:generate`                           | Passed                                                   |
| `pnpm db:migrate`                            | Passed                                                   |
| `pnpm db:seed`                               | Passed                                                   |
| `pnpm db:seed:verify`                        | Passed                                                   |
| focused security/lifecycle Vitest selection  | 15 passed; 48 unrelated skipped                          |
| `pnpm lint`                                  | Passed; architecture 9 roots                             |
| `pnpm typecheck`                             | Passed; 9 workspace projects                             |
| `pnpm test`                                  | 29 files, 277 tests passed; architecture 9 roots         |
| isolated clean `pnpm test:e2e`               | 16 passed; 10 explicit skips; 0 failed                   |
| `pnpm build`                                 | Passed; 9 workspace projects and 22 generated web routes |
| `pnpm format:check`                          | Passed                                                   |
| working and committed diff whitespace checks | Passed                                                   |

## Intentional exclusions and known debt

Excluded: attachments/media/evidence, verification or trust badges, moderation, payments, job applications, rental handover/return, property confirmation outcomes, public requirements, seller outreach from a requirement, and SMS/email/push providers. Automatic request expiry is represented but not scheduled. Requirement expiry is processed by the worker, but an approaching-expiry reminder schedule is not configured.

The provider-neutral notification intent/attempt boundary is deliberate future-facing debt; only `IN_APP` is active. No direct seller publication path was introduced.
