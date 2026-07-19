import type { ApiErrorEnvelope } from "@kroybikroy/contracts";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export class PrivateApiError extends Error {
  constructor(
    readonly status: number,
    readonly envelope: ApiErrorEnvelope | null,
  ) {
    super(envelope?.error.messageKey ?? `Private API request failed with ${status}.`);
    this.name = "PrivateApiError";
  }
}

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const value = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("kb_csrf="));
  return value ? decodeURIComponent(value.slice("kb_csrf=".length)) : null;
}

export async function privateApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const method = (init.method ?? "GET").toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = csrfToken();
    if (csrf) headers.set("x-csrf-token", csrf);
  }
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) {
    const envelope = (await response.json().catch(() => null)) as ApiErrorEnvelope | null;
    throw new PrivateApiError(response.status, envelope);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function idempotencyKey(): string {
  return globalThis.crypto.randomUUID();
}
