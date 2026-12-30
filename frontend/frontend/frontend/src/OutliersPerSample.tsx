import { useEffect, useMemo, useState } from "react";
import Plot from "react-plotly.js";
import type { Data } from "plotly.js";
import { getOutliersPerSample, type DatasetOutlierCounts } from "./api";
import { usePlotClick } from "./usePlotClick";

interface OutliersPerSampleProps {
  /** Sample ID prefix to highlight. Only datasets with a match are shown. */
  highlight?: string;
  onSelectSample: (sampleId: string) => void;
}

const MAX_NAMED = 3;
const TICKS = [0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

/** Quantile with linear interpolation; `sorted` must be ascending. */
function quantile(sorted: number[], q: number): number {
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

const formatCount = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function CountsPlot({
  data,
  highlight,
  onSelectSample,
}: {
  data: DatasetOutlierCounts;
  highlight: string;
  onSelectSample: (sampleId: string) => void;
}) {
  const onInitialized = usePlotClick(onSelectSample);

  const { traces, matches, median, p90, max } = useMemo(() => {
    // The API sorts samples by outlier count, so the index is the rank.
    const points = data.samples.map((s, i) => ({ ...s, rank: i + 1 }));
    const counts = points.map((p) => p.nOutliers);
    const isMatch = (id: string) =>
      highlight !== "" && id.toLowerCase().startsWith(highlight);
    const base = (group: typeof points) => ({
      type: "scatter" as const,
      x: group.map((p) => p.rank),
      // The axis is logarithmic, so counts are shifted by 1 to keep zeros.
      y: group.map((p) => p.nOutliers + 1),
      hovertext: group.map(
        (p) =>
          `<b>${p.sampleId}</b><br>${p.nOutliers} outlier${p.nOutliers === 1 ? "" : "s"}` +
          `<br>${p.nGenes} genes tested`,
      ),
      hoverinfo: "text" as const,
      customdata: group.map((p) => p.sampleId),
    });
    const matches = points.filter((p) => isMatch(p.sampleId));
    const result: Data[] = [
      {
        ...base(points.filter((p) => !isMatch(p.sampleId))),
        mode: "markers",
        name: "Samples",
        marker: { color: "#9ca3af", size: 7 },
      },
    ];
    if (matches.length > 0) {
      result.push({
        ...base(matches),
        mode: "markers",
        name: "Searched",
        marker: { color: "#1e40af", size: 11 },
      });
    }
    return {
      traces: result,
      matches,
      median: quantile(counts, 0.5),
      p90: quantile(counts, 0.9),
      max: counts[counts.length - 1],
    };
  }, [data, highlight]);

  const line = (value: number, dash: "dash" | "dot") => ({
    type: "line" as const,
    xref: "paper" as const,
    x0: 0,
    x1: 1,
    y0: value + 1,
    y1: value + 1,
    line: { color: "#4b5563", width: 1, dash },
  });

  return (
    <div className="plot-panel">
      <header className="plot-header">
        <h3>{data.datasetLabel}</h3>
        <p className="plot-meta">
          {data.samples.length} samples · median {formatCount(median)} · 90th percentile{" "}
          {formatCount(p90)} · highest {max}
        </p>
        {matches.length > 0 && matches.length <= MAX_NAMED && (
          <p className="searched-sample">
            {matches
              .map(
                (m) =>
                  `${m.sampleId}: ${m.nOutliers} outlier${m.nOutliers === 1 ? "" : "s"}`,
              )
              .join(" · ")}
          </p>
        )}
      </header>
      <Plot
        divId={`outliers-per-sample-${data.dataset}`}
        data={traces}
        layout={{
          autosize: true,
          height: 300,
          margin: { l: 50, r: 15, t: 20, b: 45 },
          xaxis: { title: { text: "Sample rank" } },
          yaxis: {
            title: { text: "Outliers" },
            type: "log",
            range: [-0.08, Math.log10(Math.max(max, 5) + 1) * 1.12],
            tickvals: TICKS.map((t) => t + 1),
            ticktext: TICKS.map(String),
          },
          shapes: [line(median, "dash"), line(p90, "dot")],
          hovermode: "closest",
          showlegend: false,
          paper_bgcolor: "#ffffff",
          plot_bgcolor: "#fafafa",
        }}
        config={{ responsive: true, displayModeBar: false }}
        style={{ width: "100%" }}
        onInitialized={onInitialized}
      />
    </div>
  );
}

export function OutliersPerSample({ highlight = "", onSelectSample }: OutliersPerSampleProps) {
  const [datasets, setDatasets] = useState<DatasetOutlierCounts[]>([]);
  const [error, setError] = useState<string | null>(null);
  const prefix = highlight.trim().toLowerCase();

  useEffect(() => {
    let current = true;
    getOutliersPerSample()
      .then((result) => current && setDatasets(result))
      .catch((err: Error) => current && setError(err.message));
    return () => {
      current = false;
    };
  }, []);

  const shown = datasets.filter(
    (d) => !prefix || d.samples.some((s) => s.sampleId.toLowerCase().startsWith(prefix)),
  );
  if (shown.length === 0 && !error) return null;

  return (
    <section className="outliers-per-sample">
      <h2>Outliers per sample</h2>
      {error ? (
        <p className="plot-meta">{error}</p>
      ) : (
        <>
          <p className="plot-meta">
            {prefix && "Blue: the sample you searched for. "}
            Dashed line: median. Dotted line: 90th percentile. The count axis is
            logarithmic. Click a dot to open that sample.
          </p>
          <div className="outliers-per-sample-grid">
            {shown.map((d) => (
              <CountsPlot
                key={d.dataset}
                data={d}
                highlight={prefix}
                onSelectSample={onSelectSample}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
