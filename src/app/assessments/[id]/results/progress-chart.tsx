"use client";

import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { getAssessmentReport } from "@/lib/assessment/tracking";

type Comparison = ReturnType<typeof getAssessmentReport>["comparison"];

export default function ProgressChart({ comparison }: { comparison: Comparison }) {
  const data = comparison.map(({ name, baseline, reassessment }) => ({
    name, baseline: baseline.level, reassessment: reassessment.level,
  }));
  if (!data.some(({ baseline, reassessment }) => baseline !== null || reassessment !== null)) return null;

  return (
    <div className="min-w-0" style={{ height: Math.max(180, data.length * 58 + 55) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" accessibilityLayer>
          <XAxis type="number" domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} />
          <YAxis type="category" dataKey="name" width={145} />
          <Tooltip />
          <Legend />
          <Bar dataKey="baseline" name="Baseline" fill="#2563eb" />
          <Bar dataKey="reassessment" name="Reassessment" fill="#0f766e" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
