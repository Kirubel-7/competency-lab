"use client";

import {
  ClipboardCheck, Crosshair, FileBarChart, FlaskConical, LayoutDashboard, Package, SlidersHorizontal, TrendingUp,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { aiStatusChanged, type AiStatus } from "./ai-status";

const links = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Assessment", href: "/assessment", icon: ClipboardCheck },
  { label: "Diagnostic Report", href: "/diagnostic-report", icon: FileBarChart },
  { label: "Training Prescriptions", href: "/training-prescriptions", icon: Crosshair },
  { label: "Performance History", href: "/assessments", icon: TrendingUp },
  { label: "Competency Packages", href: "/competency-packages", icon: Package },
];

const labels = {
  connected: "Connected",
  disconnected: "Disconnected",
  restricted: "Signed in · usage disabled",
  reauthentication: "Sign-in required",
  unavailable: "Connection unavailable",
  loading: "Checking connection",
};

const statusColors = {
  connected: "bg-success",
  disconnected: "bg-muted",
  restricted: "bg-warning",
  reauthentication: "bg-warning",
  unavailable: "bg-error",
  loading: "bg-muted",
};

function StatusIndicator({ status }: { status: keyof typeof labels }) {
  return (
    <span className="inline-flex shrink-0 items-center" title={labels[status]} role="status">
      <span className={`size-2 rounded-full ${statusColors[status]}`} aria-hidden="true" />
      <span className="sr-only">{labels[status]}</span>
    </span>
  );
}

function navSurface(active: boolean) {
  return active ? "border-outline bg-elevated text-foreground"
    : "border-transparent text-muted hover:bg-panel hover:text-foreground";
}

function NavigationItem({ href, icon: Icon, label, active }: {
  href: string;
  icon: LucideIcon;
  label: string;
  active: boolean;
}) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2 rounded-[6px] border p-2 transition-colors duration-120 ease-out focus-visible:outline-offset-2 ${navSurface(active)}`}>
      <Icon size={16} className={`shrink-0 ${active ? "text-accent" : ""}`} aria-hidden="true" />
      <span className="text-label-lg">{label}</span>
    </Link>
  );
}

function AiSettingsItem({ active }: { active: boolean }) {
  const [status, setStatus] = useState<AiStatus>();
  useEffect(() => {
    let controller: AbortController | undefined;
    async function refresh() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/ai-status", { cache: "no-store", signal: request.signal });
        if (!response.ok) throw new Error("Status unavailable");
        const data: AiStatus = await response.json();
        if (!request.signal.aborted) setStatus(data);
      } catch {
        if (!request.signal.aborted) setStatus({ model: null, configuration: "unavailable", connection: "unavailable" });
      }
    }
    void refresh();
    window.addEventListener(aiStatusChanged, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller?.abort();
      window.removeEventListener(aiStatusChanged, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const model = !status ? "Checking default model"
    : status.configuration === "configured" ? `Default: ${status.model}`
    : status.configuration === "unconfigured" ? "No default model" : "Default model unavailable";
  return (
    <Link href="/settings/ai" aria-current={active ? "page" : undefined}
      className={`flex items-center justify-between gap-2 rounded-[6px] border p-2 transition-colors duration-120 ease-out focus-visible:outline-offset-2 ${navSurface(active)}`}>
      <span className="flex min-w-0 items-center gap-2">
        <SlidersHorizontal size={16} className={`shrink-0 ${active ? "text-accent" : ""}`} aria-hidden="true" />
        <span className="flex min-w-0 flex-col">
          <span className="text-label-lg text-foreground">AI Settings</span>
          <span aria-live="polite" className="truncate font-mono text-mono-sm text-muted" title={model}>{model}</span>
        </span>
      </span>
      <StatusIndicator status={status?.connection ?? "loading"} />
    </Link>
  );
}

function MainNavigation({ active }: { active: string }) {
  return (
    <nav aria-label="Main navigation" className="grid grid-cols-2 gap-1 p-2 md:flex md:flex-col">
      {links.map((link) => <NavigationItem key={link.href} {...link} active={active === link.href} />)}
    </nav>
  );
}

function ResultsNavigation() {
  const params = useSearchParams();
  return <MainNavigation active={params.get("view") === "prescriptions" ? "/training-prescriptions" : "/diagnostic-report"} />;
}

export default function ApplicationShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const focused = /^\/assessments\/[^/]+\/?$/.test(pathname);
  const results = /^\/assessments\/[^/]+\/results\/?$/.test(pathname);
  const active = /^\/assessments\/[^/]+\/review\/?$/.test(pathname) ? "/diagnostic-report" : pathname;

  return (
    <div className={focused ? "min-h-dvh" : "min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)]"}>
      <a href="#main-content" className="sr-only z-20 focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:rounded-md focus:bg-panel focus:px-3 focus:py-2">
        Skip to content
      </a>
      {!focused && (
        <aside className="flex flex-col justify-between border-b border-outline bg-sidebar md:sticky md:top-0 md:h-dvh md:overflow-y-auto md:border-r md:border-b-0">
          <div className="flex flex-col">
            <Link href="/" className="flex h-14 items-center gap-2 border-b border-outline px-4 focus-visible:outline-offset-[-3px]">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-[6px] border border-outline bg-elevated text-accent">
                <FlaskConical size={16} aria-hidden="true" />
              </span>
              <span className="font-heading text-title-md tracking-tight">Competency Lab</span>
            </Link>
            {results ? (
              <Suspense fallback={<MainNavigation active="/diagnostic-report" />}>
                <ResultsNavigation />
              </Suspense>
            ) : <MainNavigation active={active} />}
          </div>
          <nav aria-label="Settings" className="border-t border-outline p-2">
            <AiSettingsItem active={pathname === "/settings/ai" || pathname === "/ai-test"} />
          </nav>
        </aside>
      )}
      <div id="main-content" tabIndex={-1} className={focused ? "min-w-0" : "workspace-content min-w-0"}>
        {children}
      </div>
    </div>
  );
}
