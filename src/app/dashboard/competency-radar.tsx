"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Radar as RadarIcon } from "lucide-react";
import {
  PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip,
} from "recharts";
import { evidenceLabel, measuredLevel, reviewLabel, type Competency } from "./competency-view";

type Point = { item: Competency; id: string; measured: number | null; required: number };
const accent = "#38bdf8";
const secondary = "#89b0c9";
const outline = "#2a2f37";
const levels = [0, 1, 2, 3, 4, 5];

function AxisLabel({ x, y, textAnchor, point, top }: {
  x: number; y: number; textAnchor?: "start" | "middle" | "end" | "inherit"; point: Point; top: boolean;
}) {
  const lines: string[] = [];
  for (const word of point.item.name.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length < 14) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word.length > 15 ? `${word.slice(0, 13)}…` : word);
  }
  const visible = lines.slice(0, 3);
  if (lines.length > 3) visible[2] += "…";
  return (
    <text x={x} y={y - (visible.length - 1) * 6 - (top ? 13 : 0)} textAnchor={textAnchor}
      className="fill-foreground text-[11px] font-medium">
      <title>{point.item.name}</title>
      {visible.map((line, index) => <tspan key={index} x={x} dy={index ? 13 : 0}>{line}</tspan>)}
      <tspan x={x} dy={14} className="fill-muted font-mono text-[10px]">{point.measured ?? "—"} / {point.required}</tspan>
    </text>
  );
}

export function RadarHeading() {
  return <div className="flex flex-col gap-1">
    <h2 id="radar-heading" className="font-heading text-[18px]/6 font-semibold tracking-[-0.2px]">Competency profile</h2>
    <p className="text-body-sm text-muted">Measured level vs. required target (0–5 scale)</p>
  </div>;
}

export function RadarPlaceholder({ title, children }: { title: string; children: string }) {
  return (
    <div className="grid min-h-64 flex-1 place-items-center rounded-[6px] border border-dashed border-outline bg-sidebar px-5 py-8 text-center">
      <div className="max-w-xs space-y-2">
        <RadarIcon size={24} className="mx-auto mb-3 text-muted" aria-hidden="true" />
        <h3 className="text-title-md">{title}</h3>
        <p className="text-body-sm text-muted">{children}</p>
      </div>
    </div>
  );
}

export default function CompetencyRadar({ items, action }: { items: Competency[]; action?: ReactNode }) {
  const groups = [
    { id: "language_specific", label: "Subject-specific" },
    { id: "general_programming", label: "General programming" },
  ].filter(({ id }) => items.some((item) => item.layer === id));
  const [group, setGroup] = useState(groups[0]?.id);
  const [page, setPage] = useState(0);
  const [width, setWidth] = useState(520);
  const members = items.filter(({ layer }) => layer === group).sort((a, b) => a.competencyId.localeCompare(b.competencyId));
  const pages = members.length > 8 ? Math.ceil(members.length / 6) : 1;
  const pageSize = Math.ceil(members.length / pages);
  const data: Point[] = members.slice(page * pageSize, (page + 1) * pageSize).map((item) => ({
    item, id: item.competencyId, measured: measuredLevel(item), required: item.targetLevel,
  }));
  const incomplete = data.some(({ measured }) => measured === null);
  const showChart = data.length >= 3 && data.some(({ measured }) => measured !== null);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RadarHeading />
        {groups.length > 0 &&
        <div role="group" aria-label="Competency group" className="inline-flex flex-wrap gap-1 rounded-[6px] border border-outline bg-sidebar p-1">
          {groups.map(({ id, label }) => <button key={id} type="button" aria-pressed={id === group}
            onClick={() => { setGroup(id); setPage(0); }}
            className={`rounded-sm px-2 py-1 text-label-md ${id === group ? "bg-elevated text-foreground" : "text-muted hover:text-foreground"}`}>
            {label}
          </button>)}
        </div>}
      </div>
      {pages > 1 && <div className="flex items-center justify-end gap-2 font-mono text-mono-sm text-muted">
        <button className="rounded-sm p-1 hover:text-foreground disabled:opacity-40" type="button" aria-label="Previous competency subset"
          disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
        <span role="status">{page + 1} / {pages}</span>
        <button className="rounded-sm p-1 hover:text-foreground disabled:opacity-40" type="button" aria-label="Next competency subset"
          disabled={page === pages - 1} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
      </div>}

      {showChart && incomplete && <p className="text-body-sm text-muted">Measured points only. Unknown levels are omitted.</p>}
      {showChart ? (
        <div className="my-auto">
          <div className="mx-auto h-[340px] w-full max-w-[520px] sm:h-[380px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} onResize={setWidth}>
              <RadarChart className="competency-radar-chart" data={data} outerRadius={width < 380 ? "64%" : "72%"}
                margin={{ top: 20, right: 22, bottom: 24, left: 22 }}
                accessibilityLayer aria-label="Competency proficiency from zero to five">
                <PolarGrid stroke={outline} />
                <PolarAngleAxis dataKey="id" axisLine={false} tickLine={false} tickSize={12}
                  tick={({ x, y, textAnchor, payload }) => {
                    const point = data.find(({ id }) => id === payload.value);
                    return point ? <AxisLabel x={Number(x)} y={Number(y)} textAnchor={textAnchor} point={point} top={point === data[0]} /> : <g />;
                  }} />
                <PolarRadiusAxis domain={[0, 5]} ticks={levels} angle={90} axisLine={false} tickCount={6}
                  tick={({ x, y, payload }) => <text x={Number(x) + 6} y={Number(y) + 3}
                    className="fill-muted font-mono text-[10px]">{payload.value}</text>} />
                <Radar dataKey="required" name="Required" className="radar-required" stroke={secondary} strokeWidth={1.75}
                  strokeDasharray="5 4" fill="none" isAnimationActive={false} />
                <Radar dataKey="measured" name="Measured" className="radar-measured" stroke={accent} strokeWidth={2}
                  fill={accent} fillOpacity={0.14} isAnimationActive={false}
                  shape={incomplete ? () => <g /> : undefined}
                  activeDot={false} dot={{ className: "radar-measured-point", r: 3.5, fill: accent, stroke: "#111315", strokeWidth: 1.5 }} />
                <Tooltip filterNull={false} content={({ active, label }) => {
                  const point = active && data.find(({ id }) => id === label);
                  return point ? (
                    <div className="rounded-[6px] border border-outline bg-elevated px-3 py-2 text-body-sm">
                      <p className="font-medium">{point.item.name}</p>
                      <p>Measured {point.measured ?? "Unknown"} · Required {point.required}</p>
                      <p className="text-muted">{evidenceLabel(point.item)} · {reviewLabel(point.item)}</p>
                    </div>
                  ) : null;
                }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : <RadarPlaceholder title="Radar unavailable">
        {data.length === 0 ? "This assessment has no competencies to display."
          : data.length < 3 ? "This view needs at least three competencies for a radar chart." : "There are no measured levels in this view yet."}
      </RadarPlaceholder>}

      <div className="flex flex-wrap items-start justify-between gap-2">
        {data.length > 0 && <details className="min-w-0 flex-1 text-body-sm" open={!showChart || undefined}>
          <summary className="w-fit cursor-pointer rounded-sm text-muted hover:text-foreground">View competency levels and evidence</summary>
          <dl className="mt-2">
            {data.map(({ item, id, measured, required }) => (
              <div key={id} className="flex flex-wrap justify-between gap-x-3 border-t border-outline py-2">
                <dt>{item.name}</dt>
                <dd className="text-muted">Measured {measured ?? "Unknown"} · Required {required} · {evidenceLabel(item)} · {reviewLabel(item)}</dd>
              </div>
            ))}
          </dl>
        </details>}
        {action}
      </div>
    </>
  );
}
