# Changelog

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
