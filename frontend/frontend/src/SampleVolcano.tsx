import { useEffect, useMemo, useRef, useState } from "react";
import Plot from "react-plotly.js";
import type { Data } from "plotly.js";
import {
  getVolcano,
  searchSamples,
  type SampleHit,
  type VolcanoData,
  type VolcanoPoint,
} from "./api";

interface PlotlyDiv extends HTMLElement {
  on: (name: string, handler: (event: { points: { customdata?: unknown }[] }) => void) => void;
  removeAllListeners: (name: string) => void;
}

interface SampleVolcanoProps {
  sampleQuery: string;
  onSelectGene: (gene: string) => void;
}

const MAX_LABELS = 10;
// SVG gets slow with a whole transcriptome, so larger plots use WebGL.
const WEBGL_THRESHOLD = 2000;

const sampleKey = (s: SampleHit) => `${s.dataset}/${s.sampleId}`;

function formatHover(p: VolcanoPoint): string {
  return [
    `<b>${p.geneName}</b>`,
    p.geneId,
    `l2fc: ${p.l2fc.toFixed(2)}`,
    `zScore: ${p.zScore.toFixed(2)}`,
    `pValue: ${p.pValue.toExponential(3)}`,
    `padjust: ${p.padjust.toExponential(3)}`,
  ].join("<br>");
}

function buildTraces(points: VolcanoPoint[]): Data[] {
  // p-values can underflow to 0, which has no logarithm. Draw those just above
  // the smallest non-zero p-value so they stay on top without squashing the rest.
  const smallest = points.reduce(
    (min, p) => (p.pValue > 0 ? Math.min(min, p.pValue) : min),
    1,
  );
  const negLog10 = (p: number) =>
    p > 0 ? -Math.log10(p) : 1 - Math.log10(smallest);

  const type = points.length > WEBGL_THRESHOLD ? "scattergl" : "scatter";
  const base = (group: VolcanoPoint[]) => ({
    x: group.map((p) => p.l2fc),
    y: group.map((p) => negLog10(p.pValue)),
    hovertext: group.map(formatHover),
    hoverinfo: "text" as const,
    customdata: group.map((p) => p.geneName),
  });
  const normal = points.filter((p) => !p.isOutlier);
  const outliers = points.filter((p) => p.isOutlier);
  const traces: Data[] = [];
  if (normal.length > 0) {
    traces.push({
      ...base(normal),
      type,
      mode: "markers",
      name: "Normal",
      marker: { color: "#9ca3af", size: 7, opacity: 0.7 },
    });
  }
  if (outliers.length > 0) {
    traces.push({
      ...base(outliers),
      type: "scatter",
      mode: "text+markers",
      name: "Outlier",
      // Points arrive sorted by p-value, so these are the strongest outliers.
      text: outliers.map((p, i) => (i < MAX_LABELS ? p.geneName : "")),
      textposition: "top center",
      cliponaxis: false,
      marker: { color: "#8b0000", size: 10 },
    });
  }
  return traces;
}

export function SampleVolcano({ sampleQuery, onSelectGene }: SampleVolcanoProps) {
  const [samples, setSamples] = useState<SampleHit[]>([]);
  const [selected, setSelected] = useState("");
  const [data, setData] = useState<VolcanoData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    searchSamples(sampleQuery)
      .then((hits) => {
        if (!current) return;
        setSamples(hits);
        setSelected(hits.length > 0 ? sampleKey(hits[0]) : "");
      })
      .catch((err: Error) => current && setError(err.message));
    return () => {
      current = false;
    };
  }, [sampleQuery]);

  const onSelectGeneRef = useRef(onSelectGene);
  useEffect(() => {
    onSelectGeneRef.current = onSelectGene;
  }, [onSelectGene]);

  // react-plotly.js loses its onClick prop when StrictMode remounts the plot in
  // development, so the listener is attached each time the plot is created.
  const attachClick = (_figure: unknown, div: PlotlyDiv) => {
    div.removeAllListeners("plotly_click");
    div.on("plotly_click", (event) => {
      const gene = event.points[0]?.customdata;
      if (typeof gene === "string") onSelectGeneRef.current(gene);
    });
  };

  const sample = samples.find((s) => sampleKey(s) === selected);

  useEffect(() => {
    if (!sample) return;
    let current = true;
    setData(null);
    setError(null);
    getVolcano(sample.dataset, sample.sampleId)
      .then((result) => current && setData(result))
      .catch((err: Error) => current && setError(err.message));
    return () => {
      current = false;
    };
  }, [sample]);

  const traces = useMemo(() => (data ? buildTraces(data.points) : []), [data]);

  if (!sample && !error) return null;

  return (
    <div className="plot-panel volcano-panel">
      <header className="volcano-header">
        <div>
          <h3>Volcano plot</h3>
          {sample && (
            <p className="plot-meta">
              {sample.sampleId} · {sample.datasetLabel} · {sample.nGenes} genes ·{" "}
              {sample.nOutliers} outlier{sample.nOutliers === 1 ? "" : "s"}
            </p>
          )}
        </div>
        {samples.length > 1 && (
          <label>
            Sample to plot
            <select value={selected} onChange={(e) => setSelected(e.target.value)}>
              {samples.map((s) => (
                <option key={sampleKey(s)} value={sampleKey(s)}>
                  {s.sampleId} · {s.datasetLabel} · {s.nOutliers} outlier
                  {s.nOutliers === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {error && <p className="plot-meta">{error}</p>}
      {!error && !data && <p className="plot-meta">Loading…</p>}
      {data && data.points.length === 0 && (
        <p className="plot-meta">
          No p-values for this dataset. Its results table needs a pValue column.
        </p>
      )}
      {data && data.points.length > 0 && (
        <>
          <Plot
            divId="volcano-plot"
            data={traces}
            layout={{
              autosize: true,
              height: 480,
              margin: { l: 60, r: 20, t: 30, b: 60 },
              xaxis: { title: { text: "log2 fold change" } },
              yaxis: { title: { text: "-log10(p-value)" }, rangemode: "tozero" },
              hovermode: "closest",
              showlegend: traces.length > 1,
              legend: { orientation: "h", y: -0.15 },
              paper_bgcolor: "#ffffff",
              plot_bgcolor: "#fafafa",
            }}
            config={{ responsive: true, displayModeBar: true }}
            style={{ width: "100%" }}
            onInitialized={attachClick}
          />
          <p className="sample-results-hint">
            Dark red: padjust &lt; 0.05 and |zScore| ≥ 2. Click a dot to plot that gene
            across all datasets.
          </p>
        </>
      )}
    </div>
  );
}
