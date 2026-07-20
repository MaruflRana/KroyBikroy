import Link from "next/link";
import type { ReactNode } from "react";

export function OperationsShell({
  children,
  activeRole,
}: {
  children: ReactNode;
  activeRole?: string | undefined;
}) {
  return (
    <div className="operations-shell">
      <header className="operations-header">
        <div>
          <Link className="operations-brand" href="/ops">
            KroyBikroy Operations
          </Link>
          <span className="demo-label">Demonstration environment</span>
        </div>
        <nav aria-label="Operations navigation">
          <Link href="/ops/listing-reviews">Listing reviews</Link>
          <span className="operations-role">Active role: {activeRole ?? "loading"}</span>
        </nav>
      </header>
      <main className="operations-main">{children}</main>
    </div>
  );
}
