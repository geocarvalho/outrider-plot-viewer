import * as demo from "./demoApi";

// True only in the static build made by `npm run build:demo`.
export const IS_DEMO = import.meta.env.MODE === "demo";

export interface Dataset {
  id: string;
  label: string;
  n_samples: number;
  n_genes: number;
}

export interface GeneHit {
  gene_id: string;
  gene_name: string;
  n_outliers: number;
  min_padj: number | null;
  n_datasets?: number;
}

export interface PlotPoint {
  sampleId: string;
  rank: number;
  normcounts: number;
  y: number;
  meanCorrected: number;
  padjust: number;
  zScore: number;
  l2fc: number;
  isOutlier: boolean;
  /** Null when the table has no pValue column or the index is too old. */
  pValue: number | null;
  /** Null when the table has no rawcounts column or the index is too old. */
  rawCount: number | null;
  expectedCount: number | null;
}

export interface PlotData {
  dataset: string;
  datasetLabel: string;
  missing?: boolean;
  geneId?: string;
  geneName?: string;
  meanCorrected?: number;
  nOutliers?: number;
  points?: PlotPoint[];
}

export interface SampleOutlier {
  sampleId: string;
  dataset: string;
  datasetLabel: string;
  geneId: string;
  geneName: string;
  normcounts: number;
  meanCorrected: number;
  padjust: number;
  zScore: number;
  l2fc: number;
  exprRank: number;
}

export interface SampleOutlierPage {
  total?: number;
  limit: number;
  offset: number;
  rows: SampleOutlier[];
}

export interface SampleHit {
  sampleId: string;
  dataset: string;
  datasetLabel: string;
  nGenes: number;
  nOutliers: number;
}

export interface DatasetOutlierCounts {
  dataset: string;
  datasetLabel: string;
  /** Sorted from fewest to most outliers. */
  samples: { sampleId: string; nGenes: number; nOutliers: number }[];
}

export interface VolcanoPoint {
  geneId: string;
  geneName: string;
  pValue: number;
  padjust: number;
  zScore: number;
  l2fc: number;
  isOutlier: boolean;
}

export interface VolcanoData {
  dataset: string;
  datasetLabel: string;
  sampleId: string;
  points: VolcanoPoint[];
}

export const SAMPLE_OUTLIER_PAGE_SIZE = 50;

export function getAllSampleOutliers(sample: string): Promise<SampleOutlierPage> {
  if (IS_DEMO) return demo.getSampleOutliers(sample);
  const params = new URLSearchParams({
    sample,
    limit: "0",
  });
  return fetchJson<SampleOutlierPage>(`/api/sample-outliers?${params}`);
}

export function getSampleOutliers(
  sample: string,
  offset = 0,
  limit = SAMPLE_OUTLIER_PAGE_SIZE,
  includeTotal = true,
): Promise<SampleOutlierPage> {
  const params = new URLSearchParams({
    sample,
    offset: String(offset),
    limit: String(limit),
    include_total: String(includeTotal),
  });
  return fetchJson<SampleOutlierPage>(`/api/sample-outliers?${params}`);
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail =
      typeof body.detail === "string" ? body.detail : `Request failed (${res.status})`;
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export function getDatasets(): Promise<Dataset[]> {
  return fetchJson<Dataset[]>("/api/datasets");
}

export function searchGenes(q: string, limit = 20): Promise<GeneHit[]> {
  if (IS_DEMO) return demo.searchGenes(q, limit);
  const params = new URLSearchParams({ q, limit: String(limit) });
  return fetchJson<GeneHit[]>(`/api/genes?${params}`);
}

export function getPlot(dataset: string, gene: string): Promise<PlotData> {
  const params = new URLSearchParams({ dataset, gene });
  return fetchJson<PlotData>(`/api/plot?${params}`);
}

export function getAllPlots(gene: string): Promise<PlotData[]> {
  if (IS_DEMO) return demo.getAllPlots(gene);
  const params = new URLSearchParams({ gene });
  return fetchJson<PlotData[]>(`/api/plots?${params}`);
}

export function searchSamples(query: string): Promise<SampleHit[]> {
  if (IS_DEMO) return demo.searchSamples(query);
  return fetchJson<SampleHit[]>(`/api/samples?${new URLSearchParams({ q: query })}`);
}

export function getOutliersPerSample(): Promise<DatasetOutlierCounts[]> {
  if (IS_DEMO) return demo.getOutliersPerSample();
  return fetchJson<DatasetOutlierCounts[]>("/api/outliers-per-sample");
}

export function getVolcano(dataset: string, sample: string): Promise<VolcanoData> {
  if (IS_DEMO) return demo.getVolcano(dataset, sample);
  return fetchJson<VolcanoData>(`/api/volcano?${new URLSearchParams({ dataset, sample })}`);
}

export async function downloadSampleOutliersCsv(sample: string): Promise<void> {
  if (IS_DEMO) {
    const { filename, blob } = await demo.sampleOutliersCsv(sample);
    saveBlob(blob, filename);
    return;
  }
  const params = new URLSearchParams({ sample });
  const res = await fetch(`/api/sample-outliers/export?${params}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail =
      typeof body.detail === "string" ? body.detail : `Download failed (${res.status})`;
    throw new Error(detail);
  }

  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? `outliers_${sample.trim()}.csv`;

  saveBlob(blob, filename);
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
