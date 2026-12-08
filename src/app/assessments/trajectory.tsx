"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { getPerformanceHistory } from "@/lib/assessment/tracking";

type Comparison = NonNullable<ReturnType<typeof getPerformanceHistory>["comparison"]>;
const ticks = [0, 1, 2, 3, 4, 5];
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

export default function Trajectory({ attempts, competencies }: Pick<Comparison, "attempts" | "competencies">) {
  const [selected, setSelected] = useState(competencies[0]?.competencyId ?? "");
  const competency = competencies.find(({ competencyId }) => competencyId === selected);
  const points = attempts.map((attempt) => {
    const result = attempt.competencies.find(({ competencyId }) => competencyId === selected);
    const evaluation = result?.reviewed ? "Human-reviewed" : "Provisional";
    const status = !result ? "Outside scope" : result.level !== null ? evaluation
      : result.reviewed ? "Human-reviewed · inconclusive" : result.evidenceStatus === "unassessed" ? "Unassessed" : "Insufficient evidence";
    return { ...attempt, level: result?.level ?? null, status, dateLabel: dateFormat.format(new Date(attempt.date)) };
  });
  const measured = points.filter(({ level }) => level !== null).length;
  const target = competency?.targetLevel;
  const detail = measured > 1 ? "Gaps mark runs without a measured level."
    : measured === 1 ? "One measured level. Progression requires another measurement."
    : "Insufficient evidence to plot a measured level.";
  return (
    <section aria-labelledby="trajectory" className="flex h-full min-w-0 flex-col gap-4 rounded-lg border border-outline bg-panel p-4 sm:p-6">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 id="trajectory" className="text-lg font-semibold leading-6">Competency trajectory</h2>
          {competencies.length > 0 && <select aria-label="Competency" className="min-w-0 max-w-[43%] text-body-sm"
            value={selected} onChange={(event) => setSelected(event.target.value)}>
            {competencies.map(({ competencyId, name }) => <option key={competencyId} value={competencyId}>{name}</option>)}
          </select>}
        </div>
        <p className="text-body-sm text-muted">{detail}</p>
      </div>
      {measured > 0 && <>
        <div className="h-[218px] min-w-0 w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={points} margin={{ top: 8, right: 16, bottom: 2, left: 0 }} accessibilityLayer
              title={`${competency?.name ?? "Competency"} measured proficiency over time`}>
              <CartesianGrid vertical={false} stroke="var(--color-outline)" />
              <XAxis dataKey="label" type="category" padding={{ left: 12, right: 14 }} interval="preserveStartEnd" minTickGap={12}
                tick={{ fill: "var(--color-muted)", fontSize: 11 }} tickLine={false} axisLine={false} tickMargin={10} />
              <YAxis domain={[0, 5]} ticks={ticks} allowDecimals={false} width={26}
                tick={{ fill: "var(--color-muted)", fontSize: 11 }} tickLine={false} axisLine={false} />
              {target !== undefined && <ReferenceLine y={target} stroke="#89b0c9" strokeDasharray="4 4" />}
              <Tooltip labelFormatter={(label) => {
                const point = points.find(({ label: key }) => key === label);
                return point ? `${label} · ${point.dateLabel}` : label;
              }} formatter={(level, _name, point) => [`Level ${level} · ${point.payload.status}`, "Measured"]}
                contentStyle={{ background: "var(--color-sidebar)", border: "1px solid var(--color-outline)", borderRadius: 6, fontSize: 12 }}
                itemStyle={{ color: "var(--color-foreground)" }} labelStyle={{ color: "var(--color-muted)" }} />
              <Line dataKey="level" type="linear" connectNulls={false} stroke="var(--color-accent)" strokeWidth={2}
                dot={{ r: 4, fill: "var(--color-background)", strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-label-md text-muted">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-4 bg-accent" /> Measured level</span>
          {target !== undefined && <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-[#89b0c9]" /> Required level {target}
          </span>}
        </div>
      </>}
      {competency && <details className="group border-t border-outline pt-3">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-label-md text-accent hover:underline [&::-webkit-details-marker]:hidden">
          <ChevronDown size={14} className="group-open:rotate-180" aria-hidden="true" /> Trajectory data
        </summary>
        <table className="mt-2 w-full text-left text-body-sm">
          <caption className="sr-only">{competency.name} progression</caption>
          <thead className="text-muted"><tr><th scope="col">Run</th><th scope="col">Date</th><th scope="col">Measured</th><th scope="col">Evidence</th></tr></thead>
          <tbody className="divide-y divide-outline">
            {points.map(({ id, label, date, dateLabel, scope, level, status }) => <tr key={id}>
              <th scope="row" className="py-1 pr-2 font-normal" title={scope}>{label}</th>
              <td className="py-1 pr-2 whitespace-nowrap"><time dateTime={date}>{dateLabel}</time></td>
              <td className="py-1 pr-2 font-mono">{level ?? "—"}</td><td className="py-1">{status}</td>
            </tr>)}
          </tbody>
        </table>
      </details>}
    </section>
  );
}
