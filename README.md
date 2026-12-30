# OUTRIDER Gene Plot Viewer

Local interactive viewer for OUTRIDER expression-rank plots across annotated result tables.

The public demo uses **synthetic data only**. Real result tables are never part of this repository.

## Prerequisites

- Python 3.10+
- Node.js 18+

## Setup

```bash
# Python API dependencies
pip install -r requirements.txt

# Frontend dependencies
cd frontend && npm install && cd ..
```

### Paths (optional)

By default, data files and the SQLite database are resolved relative to the repo root (`data/` and `data/outrider.db`). On another machine or server you can override:

| Variable | Default | Purpose |
|----------|---------|---------|
| `OUTRIDER_DATA_DIR` | `<repo>/data` | Annotated TSV files and RDS inputs |
| `OUTRIDER_DB_PATH` | `<OUTRIDER_DATA_DIR>/outrider.db` | SQLite index used by the API |
| `OUTRIDER_ODS_PATH` | `<OUTRIDER_DATA_DIR>/<default>.rds` | OUTRIDER object for `bin/outrider_plots.R` |

Example:

```bash
export OUTRIDER_DATA_DIR=/mnt/outrider/data
export OUTRIDER_DB_PATH=/mnt/outrider/outrider.db
uvicorn api.main:app --reload --port 8000
```

## Build the SQLite index

Annotated TSV files must exist under `data/`. Then run:

```bash
python bin/build_plot_db.py
```

This creates `data/outrider.db`. Re-run when new annotated files are added. Missing files are skipped with a warning.

Volcano and QQ plots need a `pValue` column in the annotated table, and observed vs expected plots need `rawcounts`. If your database was built before these plots were added, run this command once more.

Large tables (millions of rows) can take several minutes to index.

If you already have an older `outrider.db` from before sample search was added, create the sample lookup index without a full rebuild:

```bash
sqlite3 data/outrider.db "CREATE INDEX IF NOT EXISTS idx_samples_sample_outlier ON samples (sample_id, is_outlier);"
```

## Run locally

Run each command from the directory shown in the comment.

**Terminal 1 — API** (from repo root):

```bash
cd /path/to/web_expression_outlier
uvicorn api.main:app --reload --port 8000
```

**Terminal 2 — frontend** (from `frontend/`):

```bash
cd /path/to/web_expression_outlier/frontend
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Stop

Press `Ctrl+C` in each terminal where `uvicorn` and `npm run dev` are running.

If a server keeps running in the background, stop it by port:

```bash
# Frontend (Vite, port 5173)
lsof -ti :5173 | xargs kill

# API (port 8000)
lsof -ti :8000 | xargs kill
```

Use `kill -9` instead of `kill` if the process does not exit.

## Usage

The start page shows **outliers per sample** for each dataset. Each dot is a sample, ranked by its number of outliers. The dashed line is the median and the dotted line is the 90th percentile. A sample far above the rest may have a quality problem. The count axis is logarithmic, and clicking a dot opens that sample.

1. **By gene:** Search by gene symbol or Ensembl ID and click **Plot**. This clears any open sample outlier table.
2. **By sample:** Enter a sample ID prefix (e.g. `DEMO-001`; matches full IDs like `DEMO-001_muscle_rnaseq`). Click **Search** to load an outlier table. This clears any open gene plots until you click a row.
   - The table shows 50 outliers per page; paging is instant after the initial load.
   - Use **Download CSV** to export all matching outliers (not just the current page).
   - Click a row to plot that gene across all datasets (the table stays visible so you can drill into more genes).
3. **Volcano plot:** a sample search also shows a volcano plot above the table.
   - x-axis: log2 fold change (`l2fc`)
   - y-axis: -log10 of the unadjusted `pValue`
   - dark red: outliers, by the same rule as the rank plots; the 10 strongest are labelled
   - If the search matches several samples, pick one under **Sample to plot**.
   - Click a dot to plot that gene across all datasets.
   - A `pValue` of 0 is drawn just above the smallest non-zero value in the plot.
4. **Outliers per sample:** a sample search also shows the start-page plots for that sample's datasets, with the sample in blue.
5. View expression-rank dot plots for a gene across all datasets:
   - x-axis: sample rank by normalized expression
   - y-axis: normalized counts + 1
   - gray: normal samples
   - dark red: outliers (`padjust < 0.05` and `|zScore| >= 2`)
   - Two smaller plots sit below each rank plot: observed vs expected counts, and the QQ plot.
6. **Observed vs expected counts:** shows whether a sample's raw count matches what the model expected for that sample.
   - x-axis: expected count; y-axis: observed raw count; both logarithmic
   - dashed line: observed = expected. Dots far below it are under-expressed, dots far above it over-expressed.
   - Expected counts are calculated as `(rawcounts + 1) / 2^l2fc - 1`. OUTRIDER rounds `l2fc` to 2 decimals by default, so they are accurate to about 0.35%.
7. **QQ plot:** shows whether a gene's p-values behave as expected in each dataset.
   - x-axis: the -log10 p-values expected if no sample were unusual; y-axis: the observed -log10 `pValue`
   - dashed line: perfect agreement; shaded area: pointwise 95% band
   - Grey dots inside the band with a few dark red dots far above it: clear outliers in a well-fitted gene.
   - Many grey dots outside the band: the model fits the gene poorly, so treat its outliers with caution. In the demo, `HBB` shows this.
8. Hover a dot in a rank plot to see `sampleID`, `normcounts`, `meanCorrected`, `padjust`, `zScore`, `l2fc`.

## Public demo (synthetic data)

The demo is a static site: no Python server or database runs behind it. Build and preview it from the repo root:

```bash
export OUTRIDER_DATA_DIR=demo_data
python bin/make_synthetic_data.py   # random tables, fixed seed
python bin/build_plot_db.py         # same index script as for real data
python bin/export_static.py         # JSON files for the static site

cd frontend
npm install
npm run build:demo
npm run preview
```

Open the address that `npm run preview` prints. Run `unset OUTRIDER_DATA_DIR` before going back to your own data.

`export_static.py` stops if any sample ID does not start with `DEMO-`, so real results cannot be exported by accident.

The demo covers only the genes listed in `bin/demo_genes.tsv`. To add one, append a line with a new placeholder ID and the gene symbol, separated by a tab, then rebuild. Adding a gene also changes the random values of the others. With your own data, every gene in your tables is searchable.

To publish, open **Settings > Pages** on GitHub and set **Source** to **GitHub Actions**. `.github/workflows/pages.yml` then builds and deploys the demo on every push to `main`.

## API endpoints

- `GET /api/datasets`
- `GET /api/genes?q=...` (search across all datasets)
- `GET /api/plots?gene=...` (plots for all datasets)
- `GET /api/plot?dataset=...&gene=...` (single dataset)
- `GET /api/samples?q=...` (samples matching an ID prefix, including those without outliers)
- `GET /api/outliers-per-sample` (outlier count of every sample, by dataset)
- `GET /api/volcano?dataset=...&sample=...` (all genes for one sample; needs the full sample ID)
- `GET /api/sample-outliers?sample=...` (outlier genes for sample ID prefix)
  - `limit=0` — return all matching rows (used by the UI on sample search)
  - `limit=50&offset=0` — server-side paging (optional; set `include_total=false` on later pages to skip the count query)
- `GET /api/sample-outliers/export?sample=...` (download all matching outliers as CSV)

## Annotating gene names

If you need to add `geneName` to raw OUTRIDER tables first:

```bash
python bin/annotate_gene_names.py data/muscle.tsv \
  -o data/muscle.annotated.tsv
```
