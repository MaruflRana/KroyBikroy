# ADR 0003: Explicit listing review and controlled publication

- Status: Accepted
- Date: 2026-07-20
- Scope: Slice 3 listing review, revision requests, rejection, approval, and public projection

## Context

Slice 2 stops at a private immutable submission. Slice 3 must let authorised operations reviewers decide whether that exact submission needs revision, is rejected, or passes the publication checklist. Sellers must never publish directly, reviewers must never edit content, previous cycles must remain historical, and public search must contain only the approved public-safe snapshot.

## Decision

Use an explicit `ListingReviewCase` for each immutable `SUBMISSION` `ListingVersion`. A database uniqueness constraint permits one case per submission version and one cycle number per listing. Resubmission creates a new submission version and case; it does not reopen or overwrite the prior case.

Use append-only `ListingReviewDecision` records. A decision stores the exact reviewed submission-version ID, governed reason-definition version, reviewer, policy version, bilingual notice copied from the governed definition, restricted internal note, and any resulting immutable listing version. Reviewers submit a reason code, never public outcome wording.

Use dedicated `OperationalRoleAssignment` records for `LISTING_REVIEWER` and `OPERATIONS_LEAD`. Account paths and organisation memberships do not confer operations access. Role state, assignment, exact case version, exact submission version, and self/organisation-review conflicts are rechecked server-side during claims and decisions.

Approval is the only `IN_REVIEW` to `PUBLISHED` transition. The approval transaction records the immutable decision and approval version, changes the listing state, writes safe audit events and idempotency state, and emits `listing.published.v1`. It does not synchronously create a search document.

The worker claims the outbox event with the existing attempt-count fence, revalidates the listing and active references, reads the exact reviewed submission snapshot, and upserts a public-safe `ListingSearchDocument`. Public search and detail require a current projection whose listing version matches the published listing version.

## Consequences

- Seller revisions remain editable only in `NEEDS_REVISION`; saves create `REVISION_SAVE` versions and resubmission starts a new cycle.
- Rejection is private and read-only. Appeals are explicitly outside this slice.
- Approval means only that the defined publication checklist was completed. It creates no verification, authenticity, safety, ownership, or guarantee claim.
- Publication can temporarily show the seller “Approved — preparing public listing” while public routes remain unavailable.
- Operational identities and internal notes stay in operations DTOs only; they do not enter seller DTOs, public DTOs, or search projections.
- A failed worker attempt is safely retryable, and a stale worker lease cannot commit projection changes because projection mutation and fenced event completion share one transaction.

## Rejected alternatives

- A mutable review status and reason on `Listing`: loses cycle history and exact-version binding.
- Reviewer-authored public explanation: bypasses governed bilingual policy wording.
- Synchronous projection during approval: couples HTTP success to search infrastructure and weakens retry/fencing behavior.
- Reusing account path or organisation role for operations access: conflates marketplace participation with internal authority.
