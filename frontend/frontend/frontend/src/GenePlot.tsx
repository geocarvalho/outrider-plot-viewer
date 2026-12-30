import Plot from "react-plotly.js";
import type { Data } from "plotly.js";
import type { PlotData } from "./api";
import { GeneCountsPlot } from "./GeneCountsPlot";
import { GeneQQPlot } from "./GeneQQPlot";

interface GenePlotProps {
  data: PlotData;
  datasetLabel: string;
}

function formatHover(p: NonNullable<PlotData["points"]>[number]): string {
  return [
    `<b>${p.sampleId}</b>`,
    `normcounts: ${p.normcounts.toFixed(2)}`,
    `meanCorrected: ${p.meanCorrected.toFixed(2)}`,
    `padjust: ${p.padjust.toExponential(3)}`,
    `zScore: ${p.zScore.toFixed(2)}`,
    `l2fc: ${p.l2fc.toFixed(2)}`,
  ].join("<br>");
}

export function GenePlot({ data, datasetLabel }: GenePlotProps) {
  if (data.missing || !data.points?.length) {
    return (
      <div className="plot-panel plot-missing">
        <header className="plot-header">
          <h3>{datasetLabel}</h3>
          <p className="plot-meta">Gene not found in this dataset</p>
        </header>
      </div>
    );
  }

  const normal = data.points.filter((p) => !p.isOutlier);
  const outliers = data.points.filter((p) => p.isOutlier);

  const traces: Data[] = [];
  if (normal.length > 0) {
    traces.push({
      type: "scatter",
      mode: "markers",
      name: "Normal",
      x: normal.map((p) => p.rank),
      y: normal.map((p) => p.y),
      text: normal.map(formatHover),
      hoverinfo: "text",
      marker: { color: "#9ca3af", size: 8 },
    });
  }
  if (outliers.length > 0) {
    traces.push({
      type: "scatter",
      mode: "markers",
      name: "Outlier",
      x: outliers.map((p) => p.rank),
      y: outliers.map((p) => p.y),
      text: outliers.map(formatHover),
      hoverinfo: "text",
      marker: { color: "#8b0000", size: 10 },
    });
  }

  return (
    <div className="plot-panel">
      <header className="plot-header">
        <h3>{datasetLabel}</h3>
        <p className="plot-meta">
          {data.geneId} · {data.points.length} samples ·{" "}
          {data.nOutliers ?? 0} outlier{(data.nOutliers ?? 0) === 1 ? "" : "s"}
        </p>
      </header>

      <h4>Expression rank</h4>
      <Plot
        divId={`plot-${data.dataset}`}
        data={traces}
        layout={{
          autosize: true,
          height: 480,
          margin: { l: 60, r: 20, t: 20, b: 60 },
          xaxis: { title: { text: "Sample rank" } },
          yaxis: { title: { text: "normalized counts + 1" } },
          showlegend: traces.length > 1,
          legend: { orientation: "h", y: -0.15 },
          paper_bgcolor: "#ffffff",
          plot_bgcolor: "#fafafa",
        }}
        config={{ responsive: true, displayModeBar: true }}
        style={{ width: "100%" }}
      />

      <div className="gene-plot-grid">
        <div>
          <h4>Observed vs expected counts</h4>
          <GeneCountsPlot data={data} />
        </div>
        <div>
          <h4>QQ plot</h4>
          <GeneQQPlot data={data} />
        </div>
      </div>
    </div>
  );
}
