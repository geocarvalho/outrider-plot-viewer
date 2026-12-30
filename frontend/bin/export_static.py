#!/usr/bin/env python3
"""
export_static.py
================
Turn the demo SQLite index into JSON files that the static site loads.

Only synthetic data can be exported: the script stops if any sample ID does
not start with "DEMO-".

Usage:
    OUTRIDER_DATA_DIR=demo_data python bin/export_static.py
"""

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from api import db  # noqa: E402
from api.config import DB_PATH  # noqa: E402

OUT_DIR = ROOT / "frontend" / "demo-public" / "demo"
DEMO_PREFIX = "DEMO-"


def write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False))


def main() -> None:
    if not DB_PATH.exists():
        sys.exit(f"Database not found: {DB_PATH}")

    with db.get_conn() as conn:
        n_real = conn.execute(
            "SELECT COUNT(*) FROM samples WHERE substr(sample_id, 1, ?) != ?",
            (len(DEMO_PREFIX), DEMO_PREFIX),
        ).fetchone()[0]
        if n_real:
            sys.exit(
                f"Refusing to export: {n_real:,} rows in {DB_PATH} have sample IDs "
                f"that do not start with {DEMO_PREFIX}"
            )
        # Same grouping and columns as api.db.search_genes_all.
        genes = [
            dict(r)
            for r in conn.execute(
                """
                SELECT MIN(gene_id) AS gene_id, MAX(gene_name) AS gene_name,
                       SUM(n_outliers) AS n_outliers, MIN(min_padj) AS min_padj,
                       COUNT(DISTINCT dataset_id) AS n_datasets
                FROM genes
                GROUP BY CASE WHEN gene_name != '' THEN gene_name ELSE gene_id END
                ORDER BY SUM(n_outliers) DESC, MIN(min_padj) ASC,
                         MAX(gene_name), MIN(gene_id)
                """
            )
        ]
    if not genes:
        sys.exit(f"No genes in {DB_PATH}")

    shutil.rmtree(OUT_DIR, ignore_errors=True)
    write_json(OUT_DIR / "datasets.json", db.list_datasets())
    write_json(OUT_DIR / "genes.json", genes)
    outliers = db.get_sample_outliers(DEMO_PREFIX, limit=0)["rows"]
    write_json(OUT_DIR / "outliers.json", outliers)
    for gene in genes:
        write_json(
            OUT_DIR / "plots" / f"{gene['gene_id']}.json",
            db.get_plots_for_gene(gene["gene_id"]),
        )

    samples = db.search_samples(DEMO_PREFIX, limit=100_000)
    write_json(OUT_DIR / "samples.json", samples)
    write_json(OUT_DIR / "outliers-per-sample.json", db.get_outliers_per_sample())
    for s in samples:
        write_json(
            OUT_DIR / "volcano" / s["dataset"] / f"{s['sampleId']}.json",
            db.get_volcano_data(s["dataset"], s["sampleId"]),
        )

    size = sum(p.stat().st_size for p in OUT_DIR.rglob("*.json"))
    print(
        f"Wrote {len(genes)} genes, {len(samples)} samples and "
        f"{len(outliers)} outliers ({size / 1e6:.1f} MB) to {OUT_DIR}"
    )


if __name__ == "__main__":
    main()
