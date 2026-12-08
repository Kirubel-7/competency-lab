import type { Metadata } from "next";
import { Albert_Sans, Commissioner, Spline_Sans_Mono } from "next/font/google";
import { Suspense } from "react";
import ApplicationShell from "./ui/application-shell";
import "./theme.css";

const headings = Albert_Sans({ variable: "--font-albert", subsets: ["latin"], display: "swap" });
const body = Commissioner({ variable: "--font-commissioner", subsets: ["latin"], display: "swap" });
const mono = Spline_Sans_Mono({ variable: "--font-spline", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Competency Lab",
  description: "Measure, profile, prescribe and re-measure programming competency.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="dark" className={`${headings.variable} ${body.variable} ${mono.variable} antialiased`}>
      <body className="min-h-dvh">
        <Suspense fallback={<p className="p-8" role="status">Loading workspace?</p>}>
          <ApplicationShell>{children}</ApplicationShell>
        </Suspense>
      </body>
    </html>
  );
}
