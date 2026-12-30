import { useState } from "react";
import { downloadSampleOutliersCsv, type SampleOutlier } from "./api";

interface SampleOutlierTableProps {
  sampleQuery: string;
  rows: SampleOutlier[];
  total: number;
  limit: number;
  offset: number;
  loading?: boolean;
  onSelectGene: (gene: string) => void;
  onPageChange: (offset: number) => void;
  onDownloadError?: (message: string) => void;
}

function formatPadj(value: number): string {
  return value.toExponential(3);
}

export function SampleOutlierTable({
  sampleQuery,
  rows,
  total,
  limit,
  offset,
  loading = false,
  onSelectGene,
  onPageChange,
  onDownloadError,
}: SampleOutlierTableProps) {
  const [downloading, setDownloading] = useState(false);
  const sampleIds = [...new Set(rows.map((r) => r.sampleId))];
  const page = Math.floor(offset / limit) + 1;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + rows.length, total);

  if (total === 0 && !loading) {
    return (
      <div className="sample-results sample-results-empty">
        <p>
          No outliers found for sample prefix <strong>{sampleQuery}</strong>.
        </p>
        <p className="sample-results-hint">
          Try a longer prefix of the full sample ID (e.g.{" "}
          <code>DEMO-001_muscle_rnaseq</code>).
        </p>
      </div>
    );
  }

  return (
    <div className="sample-results">
      <header className="sample-results-header">
        <div className="sample-results-title">
          <h2>Outliers for {sampleQuery}</h2>
          <p className="sample-results-meta">
            {total} outlier{total === 1 ? "" : "s"}
            {sampleIds.length === 1
              ? ` · ${sampleIds[0]}`
              : rows.length > 0
                ? ` · ${sampleIds.length} sample${sampleIds.length === 1 ? "" : "s"} on this page`
                : ""}
          </p>
        </div>
        <button
          type="button"
          className="download-csv-button"
          disabled={downloading || loading || total === 0}
          onClick={() => {
            setDownloading(true);
            downloadSampleOutliersCsv(sampleQuery)
              .catch((err: Error) => onDownloadError?.(err.message))
              .finally(() => setDownloading(false));
          }}
        >
          {downloading ? "Downloading…" : "Download CSV"}
        </button>
      </header>
      <div className="outlier-table-wrap">
        <table className="outlier-table">
          <thead>
            <tr>
              <th>Dataset</th>
              <th>Sample</th>
              <th>Gene</th>
              <th>Gene ID</th>
              <th>normcounts</th>
              <th>meanCorrected</th>
              <th>padjust</th>
              <th>zScore</th>
              <th>l2fc</th>
              <th>expr rank</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={`${row.dataset}-${row.geneId}-${row.sampleId}`}
                className="outlier-table-row"
                onClick={() => onSelectGene(row.geneName || row.geneId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectGene(row.geneName || row.geneId);
                  }
                }}
                tabIndex={0}
                role="button"
                title={`Plot ${row.geneName || row.geneId} across all datasets`}
              >
                <td>{row.datasetLabel}</td>
                <td className="mono">{row.sampleId}</td>
                <td className="gene-cell">{row.geneName || row.geneId}</td>
                <td className="mono gene-id-cell">{row.geneId}</td>
                <td className="num">{row.normcounts.toFixed(2)}</td>
                <td className="num">{row.meanCorrected.toFixed(2)}</td>
                <td className="num">{formatPadj(row.padjust)}</td>
                <td className="num">{row.zScore.toFixed(2)}</td>
                <td className="num">{row.l2fc.toFixed(2)}</td>
                <td className="num">{row.exprRank}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer className="sample-pagination">
        <p className="sample-pagination-meta">
          Showing {rangeStart}–{rangeEnd} of {total}
          {loading ? " · Loading…" : ""}
        </p>
        <div className="sample-pagination-controls">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => onPageChange(Math.max(0, offset - limit))}
          >
            Previous
          </button>
          <span className="sample-pagination-page">
            Page {page} of {pageCount}
          </span>
          <button
            type="button"
            disabled={offset + limit >= total}
            onClick={() => onPageChange(offset + limit)}
          >
            Next
          </button>
        </div>
      </footer>
      <p className="sample-results-hint">Click a row to plot that gene across all datasets.</p>
    </div>
  );
}
