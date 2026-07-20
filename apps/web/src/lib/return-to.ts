import type { Locale } from "@kroybikroy/contracts";

const allowedPrivatePrefixes = ["/post", "/seller/listings", "/account", "/ops"];

export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  if (value.includes("\\")) return null;
  let parsed: URL;
  try {
    parsed = new URL(value, "https://kroybikroy.invalid");
  } catch {
    return null;
  }
  if (parsed.origin !== "https://kroybikroy.invalid") return null;
  if (
    !allowedPrivatePrefixes.some(
      (prefix) => parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`),
    )
  ) {
    return null;
  }
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

export function signInHref(locale: Locale, returnTo: unknown): string {
  const safePath = safeReturnTo(returnTo);
  return `/sign-in?lang=${locale}${safePath ? `&returnTo=${encodeURIComponent(safePath)}` : ""}`;
}
