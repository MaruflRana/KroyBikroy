$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$upgradeDb = "kroybikroy_slice4_upgrade_$((Get-Date).ToString('yyyyMMddHHmmss'))"
if ($upgradeDb -notmatch '^kroybikroy_slice4_upgrade_\d{14}$') {
  throw "Refusing an unsafe temporary database name: $upgradeDb"
}
$upgradeUrl = "postgresql://kroybikroy:kroybikroy_dev@localhost:55432/${upgradeDb}?schema=public"
$databaseExisted = Test-Path Env:DATABASE_URL
$previousDatabaseUrl = $env:DATABASE_URL
$legacySeedExisted = Test-Path Env:SEED_LEGACY_ONLY
$previousLegacySeed = $env:SEED_LEGACY_ONLY
$databaseCreated = $false

function Assert-LastExitCode([string]$message) {
  if ($LASTEXITCODE -ne 0) { throw $message }
}

try {
  docker compose exec -T postgres psql -U kroybikroy -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $upgradeDb"
  Assert-LastExitCode "Could not create $upgradeDb."
  $databaseCreated = $true
  $env:DATABASE_URL = $upgradeUrl

  $baseMigrations = Get-ChildItem prisma/migrations -Directory |
    Where-Object { $_.Name -ne "20260721030000_marketplace_interactions" } |
    Sort-Object Name
  foreach ($migration in $baseMigrations) {
    Get-Content (Join-Path $migration.FullName "migration.sql") -Raw |
      docker compose exec -T postgres psql -q -U kroybikroy -d $upgradeDb -v ON_ERROR_STOP=1
    Assert-LastExitCode "Failed applying $($migration.Name)."
    pnpm exec prisma migrate resolve --applied $migration.Name
    Assert-LastExitCode "Failed recording $($migration.Name)."
  }

  $env:SEED_LEGACY_ONLY = "true"
  pnpm exec prisma db seed
  Assert-LastExitCode "The pre-Slice 4 seed failed."
  Remove-Item Env:SEED_LEGACY_ONLY

  pnpm exec tsx scripts/prepare-slice4-upgrade-fixture.ts
  Assert-LastExitCode "The representative pre-Slice 4 fixture failed."
  pnpm exec prisma migrate deploy
  Assert-LastExitCode "The Slice 4 migration failed."
  pnpm db:seed
  Assert-LastExitCode "The post-migration seed failed."
  pnpm db:seed
  Assert-LastExitCode "The repeated post-migration seed failed."
  pnpm db:upgrade:verify
  Assert-LastExitCode "The upgrade verification failed."
} finally {
  if ($legacySeedExisted) { $env:SEED_LEGACY_ONLY = $previousLegacySeed } else { Remove-Item Env:SEED_LEGACY_ONLY -ErrorAction SilentlyContinue }
  if ($databaseExisted) { $env:DATABASE_URL = $previousDatabaseUrl } else { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue }
  if ($databaseCreated) {
    docker compose exec -T postgres psql -q -U kroybikroy -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE $upgradeDb WITH (FORCE)"
    Assert-LastExitCode "Could not remove temporary database $upgradeDb."
  }
}
