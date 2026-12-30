#!/usr/bin/env python3
"""
make_synthetic_data.py
======================
Write random OUTRIDER-style result tables for the public demo.

Every value is generated from a fixed random seed. No real sample is read or
used. All sample IDs start with "DEMO-", and bin/export_static.py refuses to
export anything else.

Usage:
    python bin/make_synthetic_data.py              # writes to demo_data/
"""

import argparse
import csv
import math
import random
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from api.config import DATASETS  # noqa: E402

SEED = 20260101
GENES_PATH = ROOT / "bin" / "demo_genes.tsv"
DEFAULT_OUT = ROOT / "demo_data"

# dataset id -> (tissue used in the sample ID, individuals)
COHORTS = {
    "blood_a": ("blood", range(1, 81)),
    "blood_b": ("blood", range(81, 151)),
    "blood_c": ("blood", range(151, 211)),
    "fibroblast": ("fibroblast", range(1, 121)),
    "muscle": ("muscle", range(1, 211, 3)),
}
MISSING_GENE_RATE = 0.06  # genes "not expressed" in a dataset
OUTLIERS_PER_SAMPLE = (0, 1, 2, 3, 4, 6)
# Deliberately noisy samples, so the outliers-per-sample plot has something to
# show: (dataset id, individual) -> number of planted outliers.
NOISY_SAMPLES = {("blood_b", 110): 45, ("fibroblast", 60): 90}
# Deliberately badly fitted genes, so the QQ plot has something to show: their
# p-values assume this fraction of the gene's true spread.
MISFIT_GENES = {"HBB": 0.6}

COLUMNS = [
    "geneID", "geneName", "sampleID", "pValue", "padjust", "zScore",
    "l2fc", "rawcounts", "normcounts", "meanCorrected",
]


def benjamini_yekutieli(pvalues: list[float]) -> list[float]:
    """Adjust p-values with the method OUTRIDER uses by default."""
    n = len(pvalues)
    c_n = sum(1 / i for i in range(1, n + 1))
    adjusted = [1.0] * n
    running = 1.0
    order = sorted(range(n), key=lambda i: pvalues[i], reverse=True)
    for position, i in enumerate(order):
        rank = n - position
        running = min(running, pvalues[i] * n * c_n / rank)
        adjusted[i] = running
    return adjusted


def plant_noise(dataset_id: str, genes, samples) -> dict[tuple[int, str], float]:
    """Extra shifts, in units of the gene's spread, for the noisy samples.

    Uses its own random stream so that the rest of the data does not change.
    """
    shifts = {}
    for (noisy_dataset, individual), n in NOISY_SAMPLES.items():
        if noisy_dataset != dataset_id:
            continue
        rng = random.Random(f"{SEED}-{dataset_id}-{individual}")
        sample = next(s for s in samples if s.startswith(f"DEMO-{individual:03d}_"))
        for g in rng.sample(range(len(genes)), n):
            direction = -1 if rng.random() < 0.75 else 1
            shifts[g, sample] = direction * rng.uniform(7, 11)
    return shifts


def make_dataset(rng: random.Random, dataset_id: str, genes, samples) -> list[list]:
    noise = plant_noise(dataset_id, genes, samples)
    planted = {
        sample: set(rng.sample(range(len(genes)), rng.choice(OUTLIERS_PER_SAMPLE)))
        for sample in samples
    }
    size_factor = {s: math.exp(rng.gauss(0, 0.25)) for s in samples}
    # A separate stream, so that adding it did not change the values above.
    fit_rng = random.Random(f"{SEED}-{dataset_id}-expected")
    batch = {s: fit_rng.gauss(0, 1) for s in samples}
    by_sample = {s: [] for s in samples}

    for g, (gene_id, gene_name) in enumerate(genes):
        mean = math.exp(rng.uniform(math.log(80), math.log(8000)))
        spread = rng.uniform(0.15, 0.4)  # sd on the log2 scale
        model_spread = spread * MISFIT_GENES.get(gene_name, 1)
        loading = fit_rng.gauss(0, 0.35)
        raw_counts, expected_counts, deviations = [], [], []
        for s in samples:
            log2_dev = rng.gauss(0, spread)
            if g in planted[s]:
                # Mostly loss of expression, sometimes gain.
                direction = -1 if rng.random() < 0.75 else 1
                log2_dev = direction * rng.uniform(7, 11) * spread
            if (g, s) in noise:
                log2_dev = noise[g, s] * spread
            # What a fitted model would expect: sequencing depth and batch.
            expected = mean * size_factor[s] * 2 ** (loading * batch[s])
            raw_counts.append(round(expected * 2**log2_dev))
            expected_counts.append(expected)
            deviations.append(log2_dev)

        counts = [mean * raw / exp for raw, exp in zip(raw_counts, expected_counts)]
        mean_corrected = statistics.fmean(counts)
        # The same definition as OUTRIDER's l2fc.
        logs = [
            math.log2((raw + 1) / (exp + 1))
            for raw, exp in zip(raw_counts, expected_counts)
        ]
        centre, sd = statistics.fmean(logs), statistics.stdev(logs)
        for s, raw, count, l2fc, dev in zip(
            samples, raw_counts, counts, logs, deviations
        ):
            z = (l2fc - centre) / sd
            # From the known spread, not the z-score: an outlier inflates the
            # sample sd, which would make every other p-value too large.
            p = max(math.erfc(abs(dev / model_spread) / math.sqrt(2)), 1e-300)
            by_sample[s].append(
                [gene_id, gene_name, s, p, None, round(z, 2), round(l2fc, 2),
                 raw, round(count, 2), round(mean_corrected, 2)]
            )

    rows = []
    for sample_rows in by_sample.values():
        for row, padj in zip(
            sample_rows, benjamini_yekutieli([r[3] for r in sample_rows])
        ):
            row[3], row[4] = f"{row[3]:.6g}", f"{padj:.6g}"
            rows.append(row)
    return rows


def main() -> None:
    ap = argparse.ArgumentParser(description="Generate synthetic demo tables")
    ap.add_argument("-o", "--out-dir", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args()

    # The demo files reuse the real file names, so never write over real data.
    real_dirs = {(ROOT / "data").resolve()} | {
        Path(d["path"]).parent.resolve()
        for d in DATASETS
        if Path(d["path"]).parent.resolve() != DEFAULT_OUT.resolve()
    }
    if args.out_dir.resolve() in real_dirs:
        sys.exit(f"Refusing to write synthetic files into {args.out_dir}")
    args.out_dir.mkdir(parents=True, exist_ok=True)

    with GENES_PATH.open(newline="") as fh:
        genes = [(r["geneID"], r["geneName"]) for r in csv.DictReader(fh, delimiter="\t")]

    rng = random.Random(SEED)
    for dataset in DATASETS:
        tissue, individuals = COHORTS[dataset["id"]]
        samples = [f"DEMO-{i:03d}_{tissue}_rnaseq" for i in individuals]
        present = [g for g in genes if rng.random() >= MISSING_GENE_RATE]
        rows = make_dataset(rng, dataset["id"], present, samples)
        path = args.out_dir / Path(dataset["path"]).name
        with path.open("w", newline="") as fh:
            writer = csv.writer(fh, delimiter="\t")
            writer.writerow(COLUMNS)
            writer.writerows(rows)
        print(f"{dataset['label']}: {len(samples)} samples x {len(present)} genes -> {path.name}")


if __name__ == "__main__":
    main()
