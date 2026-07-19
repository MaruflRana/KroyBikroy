# KroyBikroy

KroyBikroy is a bilingual, responsive marketplace foundation for Bangladesh. This repository implements the approved first public slice: homepage discovery, canonical location selection, English/Bangla/Banglish search, category and location filters, zero-result rescue, and public-safe listing detail pages.

All included marketplace records are synthetic and visibly labelled **“Demonstration data.”** This slice does not claim that users, sellers, products, properties, or documents are verified.

## Architecture

- `apps/web` — Next.js App Router public web experience
- `apps/api` — NestJS REST API and runtime OpenAPI documentation
- `apps/worker` — NestJS/BullMQ worker process boundary
- `packages/contracts` — transport-safe shared TypeScript contracts
- `packages/domain` — framework-independent category, location, listing, privacy, and search behavior
- `packages/ui` — shared presentation components
- `packages/config` — strict environment validation and Redis URL parsing
- `packages/observability` — recursive sensitive-field redaction
- `packages/testkit` — deterministic synthetic fixture identifiers
- `prisma` — PostgreSQL schema, migration, and deterministic demonstration seed

The API never returns Prisma models directly. Public listing DTOs omit exact coordinates, exact private addresses, private identifiers, evidence references, internal notes, and contact phone numbers.

## Prerequisites

- Windows 10/11 with PowerShell
- Node.js `24.x`
- pnpm `11.9.x`
- Docker Desktop with Docker Compose

The local PostgreSQL host port is `55432` to avoid common conflicts with an existing PostgreSQL service on `5432`. Redis uses `6379`.

## Windows setup

Run from the repository root:

```powershell
Copy-Item .env.example .env
pnpm install
docker compose config
docker compose up -d
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open:

- Web: <http://localhost:3000>
- API health: <http://localhost:4000/api/v1/health>
- OpenAPI UI: <http://localhost:4000/api/docs>
- OpenAPI JSON: <http://localhost:4000/api/docs-json>

`pnpm dev` builds internal workspace packages first, then runs the web, API, and worker concurrently. Stop all three with `Ctrl+C`.

## Required commands

```powershell
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm db:migrate
pnpm db:seed
```

Additional useful commands:

```powershell
pnpm db:generate
pnpm db:reset
pnpm format:check
pnpm test:architecture
pnpm exec playwright install chromium
```

`pnpm db:seed` is deterministic and refuses to run when `NODE_ENV=production`.

## Public routes

| Route                            | Approved screen / behavior                               |
| -------------------------------- | -------------------------------------------------------- |
| `/`                              | PUB-001 responsive homepage                              |
| `/locations`                     | PUB-002 canonical location selector and familiar aliases |
| Homepage/search input            | PUB-003 live search suggestions                          |
| `/search`                        | PUB-004 results, category/location filters, and sorting  |
| `/search?q=...` with no match    | PUB-005 zero-result rescue                               |
| `/listing/[slug]`                | PUB-006 public-safe category-specific detail             |
| `/post`, `/messages`, `/account` | Honest later-slice boundary pages                        |

Use `?lang=bn` for Bangla interface content. Selected canonical locations are carried as `location` and a public label, while the API applies descendant-aware filtering through the search projection.

## REST API

All public JSON endpoints are under `/api/v1`:

- `GET /health`
- `GET /categories`
- `GET /locations/search?q=...`
- `GET /locations/:id/children`
- `GET /search?q=...&category=...&location=...&sort=...`
- `GET /listings/:slug`

Errors use a stable envelope with a code, message key, request ID, field errors, and retryable flag. Unexpected server details are logged locally but not returned to public clients.

## Demonstration coverage

The deterministic seed provides one published record for each approved representative area: residential property rent, property sale, land/plot, mobile/electronics, vehicle, service, job, and rental item. Locations include several Dhaka areas, Purbachal in Narayanganj, and Agrabad in Chattogram to exercise the nationwide-ready hierarchy.

No real personal information, NID information, exact private address, real phone number, ownership document, or evidence reference is included.
