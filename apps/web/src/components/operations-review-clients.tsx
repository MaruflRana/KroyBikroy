"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import type {
  ListingReviewCaseDto,
  ListingReviewCaseStatus,
  ListingReviewDecisionType,
  ListingReviewQueueDto,
} from "@kroybikroy/contracts";

import { idempotencyKey, privateApi, PrivateApiError } from "../lib/private-api";
import { signInHref } from "../lib/return-to";
import { OperationsShell } from "./operations-shell";

const statuses: (ListingReviewCaseStatus | "ALL")[] = [
  "QUEUED",
  "CLAIMED",
  "IN_REVIEW",
  "NEEDS_REVISION",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "ALL",
];

function errorText(error: unknown): string {
  if (error instanceof PrivateApiError) return error.envelope?.error.code ?? error.message;
  return "operations.request_failed";
}

export function OperationsReviewQueueClient() {
  const router = useRouter();
  const [filter, setFilter] = useState<ListingReviewCaseStatus | "ALL">("QUEUED");
  const [queue, setQueue] = useState<ListingReviewQueueDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const query = filter === "ALL" ? "" : `?status=${filter}`;
    void privateApi<ListingReviewQueueDto>(`/ops/listing-reviews${query}`)
      .then((response) => {
        setQueue(response);
        setError("");
      })
      .catch((caught: unknown) => {
        if (caught instanceof PrivateApiError && caught.status === 401) {
          router.replace(signInHref("en", "/ops/listing-reviews"));
        } else setError(errorText(caught));
      });
  }, [filter]);

  return (
    <OperationsShell activeRole={queue?.activeRole}>
      <section className="operations-panel">
        <div className="operations-title-row">
          <div>
            <p className="step-kicker">CONTROLLED PUBLICATION</p>
            <h1>Listing review queue</h1>
          </div>
          <label>
            Case status
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value as typeof filter)}
            >
              {statuses.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </label>
        </div>
        {error ? (
          <p className="form-error" role="alert">
            Access unavailable: {error}
          </p>
        ) : null}
        {!queue && !error ? <p aria-live="polite">Loading review queue…</p> : null}
        {queue ? (
          <div className="operations-table-wrap">
            <table className="operations-table">
              <thead>
                <tr>
                  <th>Cycle</th>
                  <th>Listing</th>
                  <th>Category</th>
                  <th>Location</th>
                  <th>Seller</th>
                  <th>Status</th>
                  <th>Assignment</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {queue.items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.cycleNumber}</td>
                    <td>
                      <strong>{item.title.en || item.title.bn}</strong>
                      <span>{item.listingId}</span>
                    </td>
                    <td>{item.category.label.en}</td>
                    <td>{item.publicLocation.label.en}</td>
                    <td>{item.sellerType}</td>
                    <td>
                      <span className={`status-pill ${item.status.toLowerCase()}`}>
                        {item.status}
                      </span>
                    </td>
                    <td>
                      {item.assignedToCurrentActor
                        ? "Assigned to you"
                        : item.status === "QUEUED"
                          ? "Unassigned"
                          : "Other reviewer"}
                    </td>
                    <td>
                      <Link
                        className="secondary-action compact-action"
                        href={`/ops/listing-reviews/${item.id}`}
                      >
                        Open exact snapshot
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {queue.items.length === 0 ? (
              <p className="empty-queue">No cases match this status.</p>
            ) : null}
          </div>
        ) : null}
      </section>
    </OperationsShell>
  );
}

export function OperationsReviewCaseClient({ caseId }: { caseId: string }) {
  const router = useRouter();
  const [reviewCase, setReviewCase] = useState<ListingReviewCaseDto | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ListingReviewDecisionType>("NEEDS_REVISION");
  const [reasonCode, setReasonCode] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const commandKeys = useRef(new Map<string, string>());

  async function load() {
    try {
      const value = await privateApi<ListingReviewCaseDto>(
        `/ops/listing-reviews/${encodeURIComponent(caseId)}`,
      );
      setReviewCase(value);
      setError("");
    } catch (caught) {
      if (caught instanceof PrivateApiError && caught.status === 401) {
        router.replace(signInHref("en", `/ops/listing-reviews/${caseId}`));
      } else setError(errorText(caught));
    }
  }

  useEffect(() => {
    void load();
  }, [caseId]);

  const reasons = useMemo(
    () => reviewCase?.reasons.filter((reason) => reason.outcome === outcome) ?? [],
    [reviewCase?.reasons, outcome],
  );
  const selectedReason = reasons.find((reason) => reason.code === reasonCode) ?? null;

  useEffect(() => {
    if (!reasons.some((reason) => reason.code === reasonCode))
      setReasonCode(reasons[0]?.code ?? "");
  }, [outcome, reviewCase?.version]);

  async function transition(action: "claim" | "release" | "start") {
    if (!reviewCase) return;
    const signature = `${action}:${reviewCase.version}`;
    const key = commandKeys.current.get(signature) ?? idempotencyKey();
    commandKeys.current.set(signature, key);
    setBusy(true);
    setError("");
    try {
      setReviewCase(
        await privateApi<ListingReviewCaseDto>(
          `/ops/listing-reviews/${encodeURIComponent(caseId)}/${action}`,
          {
            method: "POST",
            headers: { "idempotency-key": key },
            body: JSON.stringify({ expectedCaseVersion: reviewCase.version }),
          },
        ),
      );
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  async function decide() {
    if (!reviewCase || !selectedReason || !confirmed) return;
    const signature = `decide:${reviewCase.version}:${outcome}:${selectedReason.code}:${internalNote}`;
    const key = commandKeys.current.get(signature) ?? idempotencyKey();
    commandKeys.current.set(signature, key);
    setBusy(true);
    setError("");
    try {
      setReviewCase(
        await privateApi<ListingReviewCaseDto>(
          `/ops/listing-reviews/${encodeURIComponent(caseId)}/decisions`,
          {
            method: "POST",
            headers: { "idempotency-key": key },
            body: JSON.stringify({
              expectedCaseVersion: reviewCase.version,
              reviewedSubmissionVersionId: reviewCase.snapshot.submissionVersionId,
              decisionType: outcome,
              reasonCode: selectedReason.code,
              internalNote: internalNote.trim() || null,
            }),
          },
        ),
      );
      setConfirmed(false);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <OperationsShell activeRole={reviewCase?.activeRole}>
      <section className="operations-panel">
        <Link className="text-action" href="/ops/listing-reviews">
          ← Review queue
        </Link>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {!reviewCase ? (
          <p aria-live="polite">Loading exact submitted snapshot…</p>
        ) : (
          <>
            <div className="operations-title-row">
              <div>
                <p className="step-kicker">CASE {reviewCase.id}</p>
                <h1>
                  Cycle {reviewCase.cycleNumber}:{" "}
                  {reviewCase.snapshot.title.en || reviewCase.snapshot.title.bn}
                </h1>
              </div>
              <div>
                <span className={`status-pill ${reviewCase.status.toLowerCase()}`}>
                  {reviewCase.status}
                </span>
                <p>Case version {reviewCase.version}</p>
              </div>
            </div>
            <p className="mobile-ops-notice">
              Review actions are read-only on this screen size. Use a desktop viewport to make a
              decision.
            </p>
            <div className="ops-work-grid">
              <article className="submitted-snapshot" aria-labelledby="snapshot-heading">
                <p className="step-kicker">
                  IMMUTABLE SUBMISSION {reviewCase.snapshot.submissionVersionId}
                </p>
                <h2 id="snapshot-heading">Exact submitted snapshot</h2>
                <dl>
                  <div>
                    <dt>English title</dt>
                    <dd>{reviewCase.snapshot.title.en || "—"}</dd>
                  </div>
                  <div>
                    <dt>Bangla title</dt>
                    <dd lang="bn">{reviewCase.snapshot.title.bn || "—"}</dd>
                  </div>
                  <div>
                    <dt>Listing intent</dt>
                    <dd>{reviewCase.snapshot.intent}</dd>
                  </div>
                  <div>
                    <dt>Category (English)</dt>
                    <dd>{reviewCase.snapshot.category.label.en}</dd>
                  </div>
                  <div>
                    <dt>Category (Bangla)</dt>
                    <dd lang="bn">{reviewCase.snapshot.category.label.bn}</dd>
                  </div>
                  <div>
                    <dt>Public location (English)</dt>
                    <dd>{reviewCase.snapshot.publicLocation.label.en}</dd>
                  </div>
                  <div>
                    <dt>Public location (Bangla)</dt>
                    <dd lang="bn">{reviewCase.snapshot.publicLocation.label.bn}</dd>
                  </div>
                  <div>
                    <dt>Seller type</dt>
                    <dd>{reviewCase.snapshot.sellerType}</dd>
                  </div>
                  <div>
                    <dt>Price</dt>
                    <dd>
                      {reviewCase.snapshot.price.amountMinor / 100} BDT /{" "}
                      {reviewCase.snapshot.price.period}
                    </dd>
                  </div>
                </dl>
                <h3>English description</h3>
                <p>{reviewCase.snapshot.description.en || "—"}</p>
                <h3>Bangla description</h3>
                <p lang="bn">{reviewCase.snapshot.description.bn || "—"}</p>
                <h3>Governed public attributes</h3>
                <dl>
                  {Object.entries(reviewCase.snapshot.publicAttributes).map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{String(value)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="slice-notice">
                  Listing content cannot be edited from operations review.
                </p>
              </article>

              <aside className="ops-actions" aria-label="Review actions">
                <h2>Assignment</h2>
                <p>
                  {reviewCase.assignedToCurrentActor ? "Assigned to you" : "Not assigned to you"}
                </p>
                <div className="ops-write-controls">
                  {reviewCase.status === "QUEUED" &&
                  reviewCase.activeRole === "LISTING_REVIEWER" ? (
                    <button
                      className="primary-action"
                      disabled={busy}
                      onClick={() => void transition("claim")}
                      type="button"
                    >
                      Claim case
                    </button>
                  ) : null}
                  {reviewCase.status === "CLAIMED" &&
                  (reviewCase.assignedToCurrentActor ||
                    reviewCase.activeRole === "OPERATIONS_LEAD") ? (
                    <button
                      className="secondary-action"
                      disabled={busy}
                      onClick={() => void transition("release")}
                      type="button"
                    >
                      Release case
                    </button>
                  ) : null}
                  {reviewCase.status === "CLAIMED" &&
                  reviewCase.assignedToCurrentActor &&
                  reviewCase.activeRole === "LISTING_REVIEWER" ? (
                    <button
                      className="primary-action"
                      disabled={busy}
                      onClick={() => void transition("start")}
                      type="button"
                    >
                      Start review
                    </button>
                  ) : null}
                </div>

                {reviewCase.status === "IN_REVIEW" &&
                reviewCase.assignedToCurrentActor &&
                reviewCase.activeRole === "LISTING_REVIEWER" ? (
                  <form
                    className="ops-decision-form ops-write-controls"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void decide();
                    }}
                  >
                    <h2>Governed decision</h2>
                    <label>
                      Outcome
                      <select
                        value={outcome}
                        onChange={(event) => {
                          setOutcome(event.target.value as ListingReviewDecisionType);
                          setConfirmed(false);
                        }}
                      >
                        <option value="NEEDS_REVISION">Request revision</option>
                        <option value="REJECTED">Reject</option>
                        <option value="APPROVED">Approve for publication</option>
                      </select>
                    </label>
                    <label>
                      Governed reason
                      <select
                        value={reasonCode}
                        onChange={(event) => {
                          setReasonCode(event.target.value);
                          setConfirmed(false);
                        }}
                      >
                        {reasons.map((reason) => (
                          <option key={`${reason.code}:${reason.version}`} value={reason.code}>
                            {reason.code} — {reason.title.en}
                          </option>
                        ))}
                      </select>
                    </label>
                    {selectedReason ? (
                      <div className="notice-preview">
                        <h3>User notice preview</h3>
                        <strong>{selectedReason.title.en}</strong>
                        <p>{selectedReason.explanation.en}</p>
                        <strong lang="bn">{selectedReason.title.bn}</strong>
                        <p lang="bn">{selectedReason.explanation.bn}</p>
                      </div>
                    ) : null}
                    <label>
                      Restricted internal note
                      <textarea
                        maxLength={2000}
                        required={selectedReason?.internalNoteRequired}
                        rows={5}
                        value={internalNote}
                        onChange={(event) => {
                          setInternalNote(event.target.value);
                          setConfirmed(false);
                        }}
                      />
                      <small>Operations-only. Never shown to the seller or public.</small>
                    </label>
                    <label className="confirm-decision">
                      <input
                        checked={confirmed}
                        onChange={(event) => setConfirmed(event.target.checked)}
                        type="checkbox"
                      />{" "}
                      I confirm this decision applies to submission version{" "}
                      {reviewCase.snapshot.submissionVersionId}.
                    </label>
                    <button
                      className="primary-action"
                      disabled={
                        busy ||
                        !confirmed ||
                        !selectedReason ||
                        (selectedReason.internalNoteRequired && !internalNote.trim())
                      }
                      type="submit"
                    >
                      Record immutable decision
                    </button>
                  </form>
                ) : null}
              </aside>
            </div>

            {reviewCase.decision ? (
              <section
                className="operations-history recorded-decision"
                aria-labelledby="recorded-decision-heading"
              >
                <p className="step-kicker">IMMUTABLE REVIEW OUTCOME</p>
                <h2 id="recorded-decision-heading">Recorded decision</h2>
                <dl>
                  <div>
                    <dt>Outcome</dt>
                    <dd>{reviewCase.decision.decisionType}</dd>
                  </div>
                  <div>
                    <dt>Governed reason</dt>
                    <dd>{reviewCase.decision.reasonCode}</dd>
                  </div>
                  <div>
                    <dt>Reviewed submission version</dt>
                    <dd>{reviewCase.decision.reviewedSubmissionVersionId}</dd>
                  </div>
                  <div>
                    <dt>Policy version</dt>
                    <dd>{reviewCase.decision.policyVersion}</dd>
                  </div>
                  <div>
                    <dt>Resulting listing version</dt>
                    <dd>{reviewCase.decision.resultingListingVersion ?? "Not applicable"}</dd>
                  </div>
                  <div>
                    <dt>Decision time</dt>
                    <dd>{new Date(reviewCase.decision.decidedAt).toLocaleString("en-BD")}</dd>
                  </div>
                </dl>
                <div className="notice-preview">
                  <h3>Governed seller notice</h3>
                  <strong>{reviewCase.decision.notice.title.en}</strong>
                  <p>{reviewCase.decision.notice.explanation.en}</p>
                  <strong lang="bn">{reviewCase.decision.notice.title.bn}</strong>
                  <p lang="bn">{reviewCase.decision.notice.explanation.bn}</p>
                </div>
                <h3>Restricted internal note</h3>
                <p>{reviewCase.decision.internalNote ?? "No restricted note recorded."}</p>
              </section>
            ) : null}

            <section className="operations-history" aria-labelledby="case-history-heading">
              <h2 id="case-history-heading">Audit and case history</h2>
              <ol>
                {reviewCase.timeline.map((item, index) => (
                  <li key={`${item.createdAt}:${index}`}>
                    <strong>{item.action}</strong>
                    <span>{item.outcome}</span>
                    <time>{new Date(item.createdAt).toLocaleString("en-BD")}</time>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </section>
    </OperationsShell>
  );
}
