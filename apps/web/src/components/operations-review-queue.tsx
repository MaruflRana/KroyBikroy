"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type {
  ListingReviewCaseStatus,
  ListingReviewQueueDto,
  ListingReviewQueueItemDto,
} from "@kroybikroy/contracts";

import { privateApi, PrivateApiError } from "../lib/private-api";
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

function queuePath(filter: ListingReviewCaseStatus | "ALL", cursor?: string): string {
  const query = new URLSearchParams({ limit: "25" });
  if (filter !== "ALL") query.set("status", filter);
  if (cursor) query.set("cursor", cursor);
  return `/ops/listing-reviews?${query.toString()}`;
}

function uniqueItems(
  existing: ListingReviewQueueItemDto[],
  incoming: ListingReviewQueueItemDto[],
): ListingReviewQueueItemDto[] {
  return [...new Map([...existing, ...incoming].map((item) => [item.id, item])).values()];
}

function ReviewQueueTable({ items }: { items: ListingReviewQueueItemDto[] }) {
  return (
    <div className="operations-table-wrap">
      <table className="operations-table">
        <thead>
          <tr>
            <th scope="col">Cycle</th>
            <th scope="col">Listing</th>
            <th scope="col">Category</th>
            <th scope="col">Location</th>
            <th scope="col">Seller</th>
            <th scope="col">Status</th>
            <th scope="col">Assignment</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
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
                <span className={`status-pill ${item.status.toLowerCase()}`}>{item.status}</span>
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
      {items.length === 0 ? <p className="empty-queue">No cases match this status.</p> : null}
    </div>
  );
}

function ReviewPaginationControls({
  hasMore,
  loading,
  onNext,
}: {
  hasMore: boolean;
  loading: boolean;
  onNext: () => void;
}) {
  return (
    <div className="operations-pagination" aria-live="polite">
      {hasMore ? (
        <button className="secondary-action" disabled={loading} onClick={onNext} type="button">
          {loading ? "Loading next page..." : "Next page"}
        </button>
      ) : (
        <span>End of review queue.</span>
      )}
    </div>
  );
}

export function OperationsReviewQueueClient() {
  const router = useRouter();
  const requestGeneration = useRef(0);
  const [filter, setFilter] = useState<ListingReviewCaseStatus | "ALL">("QUEUED");
  const [queue, setQueue] = useState<ListingReviewQueueDto | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const generation = ++requestGeneration.current;
    setQueue(null);
    setError("");
    setLoading(true);
    void privateApi<ListingReviewQueueDto>(queuePath(filter))
      .then((response) => {
        if (requestGeneration.current !== generation) return;
        setQueue(response);
        setError("");
      })
      .catch((caught: unknown) => {
        if (requestGeneration.current !== generation) return;
        if (caught instanceof PrivateApiError && caught.status === 401) {
          router.replace(signInHref("en", "/ops/listing-reviews"));
        } else setError(errorText(caught));
      })
      .finally(() => {
        if (requestGeneration.current === generation) setLoading(false);
      });
  }, [filter, router]);

  async function nextPage() {
    if (!queue?.hasMore || !queue.nextCursor || loadingMore) return;
    const generation = requestGeneration.current;
    setLoadingMore(true);
    setError("");
    try {
      const response = await privateApi<ListingReviewQueueDto>(queuePath(filter, queue.nextCursor));
      if (requestGeneration.current !== generation) return;
      setQueue((current) =>
        current ? { ...response, items: uniqueItems(current.items, response.items) } : current,
      );
    } catch (caught) {
      if (requestGeneration.current !== generation) return;
      if (caught instanceof PrivateApiError && caught.status === 401) {
        router.replace(signInHref("en", "/ops/listing-reviews"));
      } else setError(errorText(caught));
    } finally {
      if (requestGeneration.current === generation) setLoadingMore(false);
    }
  }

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
        {loading ? <p aria-live="polite">Loading review queue...</p> : null}
        {queue ? (
          <>
            <ReviewQueueTable items={queue.items} />
            <ReviewPaginationControls
              hasMore={queue.hasMore}
              loading={loadingMore}
              onNext={() => void nextPage()}
            />
          </>
        ) : null}
      </section>
    </OperationsShell>
  );
}
