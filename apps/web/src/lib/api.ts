import type {
  PublicCategoryDto,
  PublicListingDto,
  PublicLocationDto,
  SearchResponseDto,
} from "@kroybikroy/contracts";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Marketplace API request failed with ${response.status}.`);
  return (await response.json()) as T;
}

export async function getCategories(): Promise<PublicCategoryDto[]> {
  return (await getJson<{ items: PublicCategoryDto[] }>("/categories")).items;
}

export async function getLocations(query: string): Promise<PublicLocationDto[]> {
  return (
    await getJson<{ items: PublicLocationDto[] }>(
      `/locations/search?q=${encodeURIComponent(query)}`,
    )
  ).items;
}

export function getSearch(query: {
  q?: string | undefined;
  category?: string | undefined;
  location?: string | undefined;
  sort?: string | undefined;
}): Promise<SearchResponseDto> {
  const parameters = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) parameters.set(key, value);
  }
  return getJson<SearchResponseDto>(`/search?${parameters.toString()}`);
}

export function getListing(slug: string): Promise<PublicListingDto | null> {
  return getJson<PublicListingDto>(`/listings/${encodeURIComponent(slug)}`).catch(() => null);
}
