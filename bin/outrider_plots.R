#!/usr/bin/env Rscript
# =============================================================================
# open_outrider_plots.R
# -----------------------------------------------------------------------------
# Interactive helper for RStudio: load a saved OUTRIDER object and plot genes
# by Ensembl ID. Plots display in the RStudio Plots/Viewer pane (no PNG export).
#
# Recommended use: open this file in RStudio and run it section by section
# (Ctrl/Cmd-Enter), then call plot_gene(ods, "ENSG...") for each gene.
# =============================================================================

suppressPackageStartupMessages({
  library(OUTRIDER)
})

# Repo root: bin/ is one level below project root (works from any machine).
script_path <- sub("^--file=", "", grep("^--file=", commandArgs(trailingOnly = FALSE), value = TRUE))
if (length(script_path) == 0) {
  # Fallback when run interactively in RStudio (setwd to repo root or export OUTRIDER_DATA_DIR).
  repo_root <- normalizePath(getwd(), winslash = "/", mustWork = TRUE)
} else {
  repo_root <- normalizePath(file.path(dirname(script_path), ".."), winslash = "/", mustWork = TRUE)
}
data_dir <- Sys.getenv("OUTRIDER_DATA_DIR", unset = file.path(repo_root, "data"))

# -----------------------------------------------------------------------------
# 1. Load the OUTRIDER object
#    Point this at your saved OutriderDataSet (.Rds / .RDS). This is the object
#    produced by the OUTRIDER() workflow (the same one your results table came
#    from), saved with saveRDS().
#
#    Override with OUTRIDER_ODS_PATH or edit default_rds below.
# -----------------------------------------------------------------------------
default_rds <- "fibroblast.rds"
ods_path <- Sys.getenv(
  "OUTRIDER_ODS_PATH",
  unset = file.path(data_dir, default_rds)
)

ods <- readRDS(ods_path)
stopifnot(is(ods, "OutriderDataSet"))
message("Loaded OUTRIDER object: ",
        ncol(ods), " samples x ", nrow(ods), " genes")

# -----------------------------------------------------------------------------
# 2. Resolve an Ensembl ID to the exact geneID used inside the object.
#    Handles the version suffix automatically: you can pass "ENSG00000111640"
#    or "ENSG00000111640.10" and it will match either way.
# -----------------------------------------------------------------------------
resolve_gene <- function(ods, ensembl_id) {
  ids <- rownames(ods)
  if (ensembl_id %in% ids) return(ensembl_id)

  strip <- function(x) sub("\\.[0-9]+$", "", x)   # drop trailing .N version
  hit <- ids[strip(ids) == strip(ensembl_id)]

  if (length(hit) == 0) {
    stop("Gene not found in object: ", ensembl_id)
  }
  if (length(hit) > 1) {
    message("  Note: multiple matches, using first: ",
            paste(hit, collapse = ", "))
  }
  hit[1]
}

# -----------------------------------------------------------------------------
# 3. Plot a single gene by Ensembl ID.
#    Produces the three most useful OUTRIDER per-gene views:
#      - Expression rank : this gene's normalized counts across all samples,
#                          with aberrant samples highlighted
#      - Observed vs expected counts
#      - QQ plot of the gene's p-values
#
#    basePlot = TRUE  -> static base-R plots (Plots pane, always works)
#    basePlot = FALSE -> interactive plotly (opens in the Viewer pane)
# -----------------------------------------------------------------------------
plot_gene <- function(ods, ensembl_id, basePlot = TRUE) {
  g <- resolve_gene(ods, ensembl_id)
  message("Plotting gene: ", g)

  print(plotExpressionRank(ods, g, basePlot = basePlot))
  print(plotExpectedVsObservedCounts(ods, g, basePlot = basePlot))
  plotQQ(ods, g)

  invisible(g)
}

# -----------------------------------------------------------------------------
# 4. (Optional) helpers to find which genes to look at
# -----------------------------------------------------------------------------

# Top aberrant results across the whole dataset (returns a data.table)
top_aberrant <- function(ods, n = 20) {
  res <- results(ods)
  head(res[order(res$padjust), ], n)
}

# All aberrant calls for one sample
sample_hits <- function(ods, sample_id) {
  res <- results(ods)
  res[res$sampleID == sample_id, ]
}

# Per-sample volcano (pass a sampleID, not a geneID)
plot_sample <- function(ods, sample_id, basePlot = TRUE) {
  print(plotVolcano(ods, sample_id, basePlot = basePlot))
  invisible(sample_id)
}

# -----------------------------------------------------------------------------
# 5. USAGE EXAMPLES — run these interactively in RStudio
# -----------------------------------------------------------------------------
# # See the strongest outliers and copy an Ensembl ID to plot:
# top_aberrant(ods, 20)
#
# # Plot a gene (version optional):
# plot_gene(ods, "ENSG00000111640.10")
# plot_gene(ods, "ENSG00000111640")
#
# # Interactive plotly versions (hover over points), shown in the Viewer pane:
# plot_gene(ods, "ENSG00000111640.15", basePlot = FALSE)
#
# # Single OUTRIDER view if you only want one:
plotExpressionRank(ods, resolve_gene(ods, "ENSG00000111640.14"), basePlot = FALSE)
#
# # Everything aberrant for one sample, then its volcano:
# sample_hits(ods, "DEMO-001_blood_rnaseq")
# plot_sample(ods, "DEMO-001_blood_rnaseq")
# =============================================================================
