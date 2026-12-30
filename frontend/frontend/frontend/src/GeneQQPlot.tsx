import { useMemo } from "react";
import Plot from "react-plotly.js";
import type { Data } from "plotly.js";
import type { PlotData, PlotPoint } from "./api";
import { makeNegLog10, orderStatisticQuantile } from "./pValues";

const BAND_POINTS = 40;

type TestedPoint = PlotPoint & { pValue: number };

/** Expected p-value of the k-th smallest of n, as R's ppoints() for n > 10. */
const expectedP = (k: number, n: number) => (k - 0.5) / n;

/** Ranks spread evenly on the log scale, which is how the plot shows them. */
function bandRanks(n: number): number[] {
  const ranks = new Set<number>();
  for (let i = 0; i < BAND_POINTS; i++) {
    ranks.add(Math.round(n ** (i / (BAND_POINTS - 1))));
  }
  return [...ranks].sort((a, b) => a - b);
}

function buildTraces(tested: TestedPoint[]): Data[] {
  const n = tested.length;
  const negLog10 = makeNegLog10(tested.map((p) => p.pValue));
  const points = [...tested]
    .sort((a, b) => a.pValue - b.pValue)
    .map((p, i) => ({
      ...p,
      expected: -Math.log10(expectedP(i + 1, n)),
      observed: negLog10(p.pValue),
    }));

  const ranks = bandRanks(n);
  const bandX = ranks.map((k) => -Math.log10(expectedP(k, n)));
  const upper = ranks.map((k) => -Math.log10(orderStatisticQuantile(n, k, 0.025)));
  const lower = ranks.map((k) => -Math.log10(orderStatisticQuantile(n, k, 0.975)));
  const end = bandX[0];

  const dots = (group: typeof points, name: string, color: string, size: number): Data => ({
    type: "scatter",
    mode: "markers",
    name,
    x: group.map((p) => p.expected),
    y: group.map((p) => p.observed),
    hovertext: group.map((p) =>
      [
        `<b>${p.sampleId}</b>`,
        `pValue: ${p.pValue.toExponential(3)}`,
        `padjust: ${p.padjust.toExponential(3)}`,
        `zScore: ${p.zScore.toFixed(2)}`,
      ].join("<br>"),
    ),
    hoverinfo: "text",
    marker: { color, size },
  });

  const traces: Data[] = [
    {
      type: "scatter",
      mode: "lines",
      name: "95% band",
      x: [...bandX, ...[...bandX].reverse()],
      y: [...upper, ...[...lower].reverse()],
      fill: "toself",
      fillcolor: "rgba(156, 163, 175, 0.25)",
      line: { width: 0 },
      hoverinfo: "skip",
    },
    {
      type: "scatter",
      mode: "lines",
      name: "Expected",
      x: [0, end],
      y: [0, end],
      line: { color: "#4b5563", width: 1, dash: "dash" },
      hoverinfo: "skip",
    },
  ];
  const normal = points.filter((p) => !p.isOutlier);
  const outliers = points.filter((p) => p.isOutlier);
  if (normal.length > 0) traces.push(dots(normal, "Normal", "#9ca3af", 7));
  if (outliers.length > 0) traces.push(dots(outliers, "Outlier", "#8b0000", 10));
  return traces;
}

export function GeneQQPlot({ data }: { data: PlotData }) {
  const traces = useMemo(() => {
    const tested = (data.points ?? []).filter((p): p is TestedPoint => p.pValue != null);
    return tested.length > 0 ? buildTraces(tested) : null;
  }, [data]);

  if (!traces) {
    return (
      <p className="plot-meta">
        No QQ plot: this dataset has no p-values. Its results table needs a pValue
        column, and an older index must be rebuilt with python bin/build_plot_db.py.
      </p>
    );
  }

  return (
    <Plot
      divId={`qq-${data.dataset}`}
      data={traces}
      layout={{
        autosize: true,
        height: 480,
        margin: { l: 50, r: 15, t: 20, b: 60 },
        xaxis: { title: { text: "Expected -log10(p-value)" }, rangemode: "tozero" },
        yaxis: { title: { text: "Observed -log10(p-value)" }, rangemode: "tozero" },
        hovermode: "closest",
        showlegend: false,
        paper_bgcolor: "#ffffff",
        plot_bgcolor: "#fafafa",
      }}
      config={{ responsive: true, displayModeBar: false }}
      style={{ width: "100%" }}
    />
  );
}
