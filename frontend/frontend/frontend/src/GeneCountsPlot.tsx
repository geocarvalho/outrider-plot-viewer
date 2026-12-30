import { useMemo } from "react";
import Plot from "react-plotly.js";
import type { Data } from "plotly.js";
import type { PlotData, PlotPoint } from "./api";

type CountedPoint = PlotPoint & { rawCount: number; expectedCount: number };

/** Log-scale axis for counts drawn as count + 1, labelled with plain counts. */
function countAxis(values: number[]) {
  const low = Math.log10(Math.min(...values));
  const high = Math.log10(Math.max(...values));
  const pad = Math.max((high - low) * 0.06, 0.02);
  const steps = high - low > 1.2 ? [1, 2, 5] : [1, 1.5, 2, 3, 4, 5, 7];
  const ticks = [0];
  for (let decade = 0; decade <= Math.ceil(high); decade++) {
    for (const step of steps) {
      const tick = step * 10 ** decade;
      if (Number.isInteger(tick)) ticks.push(tick);
    }
  }
  return {
    type: "log" as const,
    range: [low - pad, high + pad],
    tickvals: ticks.map((t) => t + 1),
    ticktext: ticks.map((t) => t.toLocaleString("en-US")),
  };
}

function dots(group: CountedPoint[], name: string, color: string, size: number): Data {
  return {
    type: "scatter",
    mode: "markers",
    name,
    x: group.map((p) => p.expectedCount + 1),
    y: group.map((p) => p.rawCount + 1),
    hovertext: group.map((p) =>
      [
        `<b>${p.sampleId}</b>`,
        `observed: ${p.rawCount.toLocaleString("en-US")}`,
        `expected: ${p.expectedCount.toFixed(1)}`,
        `l2fc: ${p.l2fc.toFixed(2)}`,
        `padjust: ${p.padjust.toExponential(3)}`,
        `zScore: ${p.zScore.toFixed(2)}`,
      ].join("<br>"),
    ),
    hoverinfo: "text",
    marker: { color, size },
  };
}

export function GeneCountsPlot({ data }: { data: PlotData }) {
  const plot = useMemo(() => {
    const counted = (data.points ?? []).filter(
      (p): p is CountedPoint => p.rawCount != null && p.expectedCount != null,
    );
    if (counted.length === 0) return null;
    const expected = counted.map((p) => p.expectedCount + 1);
    const ends = [Math.min(...expected), Math.max(...expected)];
    const normal = counted.filter((p) => !p.isOutlier);
    const outliers = counted.filter((p) => p.isOutlier);
    const traces: Data[] = [
      {
        type: "scatter",
        mode: "lines",
        name: "Observed = expected",
        x: ends,
        y: ends,
        line: { color: "#4b5563", width: 1, dash: "dash" },
        hoverinfo: "skip",
      },
    ];
    if (normal.length > 0) traces.push(dots(normal, "Normal", "#9ca3af", 7));
    if (outliers.length > 0) traces.push(dots(outliers, "Outlier", "#8b0000", 10));
    return {
      traces,
      xaxis: countAxis(expected),
      yaxis: countAxis([...counted.map((p) => p.rawCount + 1), ...ends]),
    };
  }, [data]);

  if (!plot) {
    return (
      <p className="plot-meta">
        No observed vs expected plot: this dataset has no raw counts. Its results table
        needs a rawcounts column, and an older index must be rebuilt with python
        bin/build_plot_db.py.
      </p>
    );
  }

  return (
    <Plot
      divId={`counts-${data.dataset}`}
      data={plot.traces}
      layout={{
        autosize: true,
        height: 400,
        margin: { l: 65, r: 15, t: 20, b: 60 },
        xaxis: { title: { text: "Expected count" }, ...plot.xaxis },
        yaxis: { title: { text: "Observed count" }, ...plot.yaxis },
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
