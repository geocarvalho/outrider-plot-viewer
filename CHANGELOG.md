# Changelog

## 2026-12-30: Observed vs expected counts per gene

### Added

- A gene search now shows observed against expected counts for every sample, beside the QQ plot. Both axes are logarithmic and the dashed line marks observed = expected.
- Expected counts are calculated from the `rawcounts` and `l2fc` columns, using OUTRIDER's definition `l2fc = log2(raw + 1) - log2(expected + 1)`. No export from the `.rds` object is needed.
- `GET /api/plot` and `GET /api/plots` return `rawCount` and `expectedCount` for each sample.

### Changed

- The expression-rank plot is full width again, with the two smaller plots below it.
- `bin/build_plot_db.py` reads the optional `rawcounts` column.
- The demo's expected counts now vary with sequencing depth and batch, so its counts differ from the previous version.

### Upgrading

- Local use: **run `python bin/build_plot_db.py` again**, even if you rebuilt the index for the volcano plot. Until then the new plot shows a reminder, and everything else works as before.
- Datasets whose table has no `rawcounts` column do not get this plot.
- Public demo: no action needed. The GitHub workflow rebuilds it on the next push.

## 2026-12-30: QQ plot per gene

### Added

- A gene search now shows a QQ plot beside each expression-rank plot: observed against expected p-values across the dataset's samples, with outliers in dark red and a shaded 95% band.
- `GET /api/plot` and `GET /api/plots` return `pValue` for each sample.

### Changed

- The demo's p-values now come from each gene's known spread. Before, one outlier made all other p-values for that gene too large. Demo p-values and outlier counts therefore differ from the previous version.
- The demo has one deliberately badly fitted gene, `HBB`, to show what a poor QQ plot looks like.

### Upgrading

- Local use: no action needed if you rebuilt the index for the volcano plot. Otherwise run `python bin/build_plot_db.py` once. Until then, rank plots still work and the QQ plot shows a reminder.
- Datasets whose table has no `pValue` column have no QQ plot.
- Public demo: no action needed. The GitHub workflow rebuilds it on the next push.

## 2026-12-30: Outliers per sample, per dataset

### Added

- The start page shows one plot per dataset with the number of outliers in every sample, ranked from fewest to most, with the median and 90th percentile marked. Use it to spot noisy samples.
- A sample search shows the same plots for that sample's datasets, with the sample in blue.
- Clicking a dot opens that sample.
- A **Back to overview** button returns to the start page.
- API endpoint `GET /api/outliers-per-sample`.
- The demo data has two deliberately noisy samples: `DEMO-110_blood_rnaseq` (Blood B) and `DEMO-060_fibroblast_rnaseq` (Fibroblast). Results for other samples can shift slightly.

### Upgrading

- Local use: no action needed if you rebuilt the index for the volcano plot. Otherwise run `python bin/build_plot_db.py` once.
- Public demo: no action needed. The GitHub workflow rebuilds it on the next push.

## 2026-12-30: More genes in the demo

- The public demo now covers 1,279 genes, up from 152, including CFTR. The list is in `bin/demo_genes.tsv`.
- Searching for a gene outside that list now says that the demo includes only a selection of genes.
- The synthetic data was regenerated, so demo values and outliers differ from the previous version.

## 2026-12-30: Volcano plot per sample

### Added

- Searching for a sample now shows a volcano plot above the outlier table: log2 fold change against -log10(p-value), with outliers in dark red and the 10 strongest labelled.
- A **Sample to plot** menu, shown when a search matches several samples. It includes samples without outliers.
- Clicking a dot plots that gene across all datasets.
- API endpoints `GET /api/samples` and `GET /api/volcano`.

### Changed

- `bin/build_plot_db.py` reads the optional `pValue` column and stores a list of samples.

### Upgrading

- Local use: run `python bin/build_plot_db.py` once to rebuild the index. Until then the volcano panel shows a reminder, and everything else works as before.
- Datasets whose table has no `pValue` column still load, but have no volcano plot.
- Public demo: no action needed. The GitHub workflow rebuilds it on the next push.

## 2026-12-30: Public demo

- Added a static demo with synthetic data, published through GitHub Pages.
