import type { ReactNode } from "react";

export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="space-y-1">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {description && <p className="text-muted">{description}</p>}
    </header>
  );
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ui-panel space-y-2">
      <h2 className="font-semibold">{title}</h2>
      <div className="space-y-3 text-sm text-muted">{children}</div>
    </section>
  );
}
