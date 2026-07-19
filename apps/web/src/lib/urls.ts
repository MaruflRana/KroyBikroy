export type QueryValue = string | number | null | undefined;

export function buildUrl(path: string, values: Record<string, QueryValue>): string {
  const fragmentIndex = path.indexOf("#");
  const pathname = fragmentIndex >= 0 ? path.slice(0, fragmentIndex) : path;
  const fragment = fragmentIndex >= 0 ? path.slice(fragmentIndex) : "";
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  }
  const suffix = query.toString();
  return suffix ? `${pathname}?${suffix}${fragment}` : path;
}
