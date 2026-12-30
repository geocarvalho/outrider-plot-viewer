// Static stand-in for the Python API, used only by the public demo build.
// It reads JSON written by bin/export_static.py and follows api/db.py.
import type {
  DatasetOutlierCounts,
  GeneHit,
  PlotData,
  SampleHit,
  SampleOutlier,
  SampleOutlierPage,
  VolcanoData,
} from "./api";

const cache = new Map<string, Promise<unknown>>();

function load<T>(path: string): Promise<T> {
  let pending = cache.get(path);
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}demo/${path}`).then((res) => {
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      return res.json();
    });
    pending.catch(() => cache.delete(path));
    cache.set(path, pending);
  }
  return pending as Promise<T>;
}

function stripVersion(id: string): string {
  return id.replace(/\.\d+$/, "");
}

export async function searchGenes(q: string, limit: number): Promise<GeneHit[]> {
  const query = q.trim().toLowerCase();
  if (!query) return [];
  const idQuery = stripVersion(query);
  const rank = (g: GeneHit) => {
    const name = g.gene_name.toLowerCase();
    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    return g.gene_id.toLowerCase() === query ? 2 : 3;
  };
  // genes.json is already in the API's order, and sort() keeps ties in place.
  const genes = await load<GeneHit[]>("genes.json");
  return genes
    .filter(
      (g) =>
        g.gene_name.toLowerCase().startsWith(query) ||
        g.gene_id.toLowerCase().startsWith(idQuery),
    )
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, limit);
}

export async function getAllPlots(gene: string): Promise<PlotData[]> {
  const query = gene.trim().toLowerCase();
  const genes = await load<GeneHit[]>("genes.json");
  const hit =
    genes.find((g) => g.gene_name.toLowerCase() === query) ??
    genes.find((g) => stripVersion(g.gene_id.toLowerCase()) === stripVersion(query));
  if (!hit) {
    throw new Error(
      `${gene.trim()} is not in this demo, which includes only a selection of ` +
        `${genes.length.toLocaleString("en-US")} genes.`,
    );
  }
  return load<PlotData[]>(`plots/${hit.gene_id}.json`);
}

export async function getSampleOutliers(sample: string): Promise<SampleOutlierPage> {
  const prefix = sample.trim().toLowerCase();
  const all = prefix ? await load<SampleOutlier[]>("outliers.json") : [];
  const rows = all.filter((r) => r.sampleId.toLowerCase().startsWith(prefix));
  return { total: rows.length, limit: 0, offset: 0, rows };
}

export async function searchSamples(query: string): Promise<SampleHit[]> {
  const prefix = query.trim().toLowerCase();
  if (!prefix) return [];
  const samples = await load<SampleHit[]>("samples.json");
  return samples.filter((s) => s.sampleId.toLowerCase().startsWith(prefix)).slice(0, 500);
}

export function getOutliersPerSample(): Promise<DatasetOutlierCounts[]> {
  return load<DatasetOutlierCounts[]>("outliers-per-sample.json");
}

export function getVolcano(dataset: string, sample: string): Promise<VolcanoData> {
  return load<VolcanoData>(`volcano/${dataset}/${sample}.json`);
}

const CSV_COLUMNS = [
  "dataset", "datasetLabel", "sampleId", "geneName", "geneId", "normcounts",
  "meanCorrected", "padjust", "zScore", "l2fc", "exprRank",
] as const;

export async function sampleOutliersCsv(
  sample: string,
): Promise<{ filename: string; blob: Blob }> {
  const { rows } = await getSampleOutliers(sample);
  const lines = [
    CSV_COLUMNS.join(","),
    ...rows.map((r) => CSV_COLUMNS.map((c) => r[c]).join(",")),
  ];
  const safeName = sample.trim().replace(/[^\w-]+/g, "_").slice(0, 80) || "sample";
  return {
    filename: `outliers_${safeName}.csv`,
    blob: new Blob([lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }),
  };
}
