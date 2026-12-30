#!/usr/bin/env python3
"""
build_plot_db.py
================
Build SQLite index from annotated OUTRIDER TSV files for the plot viewer.

Usage:
    python bin/build_plot_db.py
    python bin/build_plot_db.py --db data/outrider.db
"""

import argparse
import csv
import math
import sqlite3
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from api.config import DATASETS, DB_PATH, PADJ_CUTOFF, ZSCORE_CUTOFF  # noqa: E402

BATCH_SIZE = 10_000
GENE_PROGRESS_EVERY = 5_000

SCHEMA = """
CREATE TABLE IF NOT EXISTS datasets (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    n_samples INTEGER NOT NULL,
    n_genes INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS genes (
    dataset_id TEXT NOT NULL,
    gene_id TEXT NOT NULL,
    gene_name TEXT NOT NULL,
    n_outliers INTEGER NOT NULL,
    min_padj REAL,
    PRIMARY KEY (dataset_id, gene_id)
);

CREATE TABLE IF NOT EXISTS samples (
    dataset_id TEXT NOT NULL,
    gene_id TEXT NOT NULL,
    sample_id TEXT NOT NULL,
    normcounts REAL NOT NULL,
    mean_corrected REAL NOT NULL,
    padjust REAL NOT NULL,
    z_score REAL NOT NULL,
    l2fc REAL NOT NULL,
    is_outlier INTEGER NOT NULL,
    expr_rank INTEGER NOT NULL,
    p_value REAL,
    raw_count REAL
);

CREATE TABLE IF NOT EXISTS sample_index (
    dataset_id TEXT NOT NULL,
    sample_id TEXT NOT NULL,
    n_genes INTEGER NOT NULL,
    n_outliers INTEGER NOT NULL,
    PRIMARY KEY (dataset_id, sample_id)
);

CREATE INDEX IF NOT EXISTS idx_samples_dataset_gene
    ON samples (dataset_id, gene_id);
CREATE INDEX IF NOT EXISTS idx_genes_dataset_name
    ON genes (dataset_id, gene_name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_genes_dataset_id
    ON genes (dataset_id, gene_id);
CREATE INDEX IF NOT EXISTS idx_samples_sample_outlier
    ON samples (sample_id, is_outlier);
"""

SAMPLE_INSERT = """
INSERT INTO samples (
    dataset_id, gene_id, sample_id, normcounts, mean_corrected,
    padjust, z_score, l2fc, is_outlier, expr_rank, p_value,
    raw_count
) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
"""

GENE_INSERT = """
INSERT INTO genes (dataset_id, gene_id, gene_name, n_outliers, min_padj)
VALUES (?,?,?,?,?)
"""


def init_db(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA)
    # Add columns that databases built by older versions do not have.
    columns = {row[1] for row in conn.execute("PRAGMA table_info(samples)")}
    for column in ("p_value", "raw_count"):
        if column not in columns:
            conn.execute(f"ALTER TABLE samples ADD COLUMN {column} REAL")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")


def parse_optional_float(value: str | None) -> float | None:
    """Return None for a missing column, an empty cell or NA/NaN."""
    try:
        number = float(value or "nan")
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def clear_dataset(conn: sqlite3.Connection, dataset_id: str) -> None:
    conn.execute("DELETE FROM samples WHERE dataset_id = ?", (dataset_id,))
    conn.execute("DELETE FROM sample_index WHERE dataset_id = ?", (dataset_id,))
    conn.execute("DELETE FROM genes WHERE dataset_id = ?", (dataset_id,))
    conn.execute("DELETE FROM datasets WHERE id = ?", (dataset_id,))


def flush_samples(conn: sqlite3.Connection, rows: list[tuple]) -> None:
    if rows:
        conn.executemany(SAMPLE_INSERT, rows)
        rows.clear()


def flush_genes(conn: sqlite3.Connection, rows: list[tuple]) -> None:
    if rows:
        conn.executemany(GENE_INSERT, rows)
        rows.clear()


def process_gene_rows(
    dataset_id: str,
    gene_id: str,
    rows: list[tuple],
) -> tuple[list[tuple], tuple]:
    gene_name = rows[0][0]
    processed = []
    for gene_name, sample_id, normcounts, mean_corrected, padjust, z_score, l2fc, p_value, raw_count in rows:
        is_outlier = int(padjust < PADJ_CUTOFF and abs(z_score) >= ZSCORE_CUTOFF)
        processed.append(
            (sample_id, normcounts, mean_corrected, padjust, z_score, l2fc, is_outlier, p_value, raw_count)
        )

    processed.sort(key=lambda r: (r[1], r[0]))

    sample_rows = []
    n_outliers = 0
    min_padj = None
    for rank, (sample_id, normcounts, mean_corrected, padjust, z_score, l2fc, is_outlier, p_value, raw_count) in enumerate(
        processed, start=1
    ):
        sample_rows.append(
            (
                dataset_id,
                gene_id,
                sample_id,
                normcounts,
                mean_corrected,
                padjust,
                z_score,
                l2fc,
                is_outlier,
                rank,
                p_value,
                raw_count,
            )
        )
        if is_outlier:
            n_outliers += 1
            min_padj = padjust if min_padj is None else min(min_padj, padjust)

    gene_row = (dataset_id, gene_id, gene_name, n_outliers, min_padj)
    return sample_rows, gene_row


def ingest_dataset(conn: sqlite3.Connection, dataset: dict) -> None:
    dataset_id = dataset["id"]
    label = dataset["label"]
    path = Path(dataset["path"])

    if not path.exists():
        print(f"  Skipping {dataset_id}: file not found ({path})")
        return

    print(f"\nIngesting {label} ({dataset_id}) from {path.name}...")
    t0 = time.time()
    clear_dataset(conn, dataset_id)

    conn.execute("DROP TABLE IF EXISTS staging")
    conn.execute(
        """
        CREATE TEMP TABLE staging (
            gene_id TEXT NOT NULL,
            gene_name TEXT NOT NULL,
            sample_id TEXT NOT NULL,
            normcounts REAL NOT NULL,
            mean_corrected REAL NOT NULL,
            padjust REAL NOT NULL,
            z_score REAL NOT NULL,
            l2fc REAL NOT NULL,
            p_value REAL,
            raw_count REAL
        )
        """
    )

    with path.open(newline="") as fh:
        reader = csv.DictReader(fh, delimiter="\t")
        required = {
            "geneID", "geneName", "sampleID", "padjust", "zScore",
            "l2fc", "normcounts", "meanCorrected",
        }
        if not reader.fieldnames or not required.issubset(reader.fieldnames):
            missing = required - set(reader.fieldnames or [])
            raise ValueError(f"{path}: missing columns {sorted(missing)}")
        if "pValue" not in reader.fieldnames:
            print("  no pValue column: no volcano or QQ plots for this dataset")
        if "rawcounts" not in reader.fieldnames:
            print("  no rawcounts column: no observed vs expected plots for this dataset")

        batch = []
        row_count = 0
        for row in reader:
            batch.append(
                (
                    row["geneID"],
                    row["geneName"] or "",
                    row["sampleID"],
                    float(row["normcounts"]),
                    float(row["meanCorrected"]),
                    float(row["padjust"]),
                    float(row["zScore"]),
                    float(row["l2fc"]),
                    parse_optional_float(row.get("pValue")),
                    parse_optional_float(row.get("rawcounts")),
                )
            )
            if len(batch) >= BATCH_SIZE:
                conn.executemany(
                    "INSERT INTO staging VALUES (?,?,?,?,?,?,?,?,?,?)", batch
                )
                row_count += len(batch)
                batch.clear()
                if row_count % 500_000 == 0:
                    print(f"  staged {row_count:,} rows...")
        if batch:
            conn.executemany("INSERT INTO staging VALUES (?,?,?,?,?,?,?,?,?,?)", batch)
            row_count += len(batch)

    print(f"  staged {row_count:,} rows; computing ranks and outliers...")
    conn.execute("CREATE INDEX idx_staging_gene ON staging (gene_id)")
    conn.commit()

    gene_ids = [
        row[0]
        for row in conn.execute("SELECT DISTINCT gene_id FROM staging ORDER BY gene_id")
    ]

    sample_batch: list[tuple] = []
    gene_batch: list[tuple] = []
    for i, gene_id in enumerate(gene_ids, start=1):
        rows = conn.execute(
            """
            SELECT gene_name, sample_id, normcounts, mean_corrected,
                   padjust, z_score, l2fc, p_value, raw_count
            FROM staging
            WHERE gene_id = ?
            """,
            (gene_id,),
        ).fetchall()
        new_samples, gene_row = process_gene_rows(dataset_id, gene_id, rows)
        sample_batch.extend(new_samples)
        gene_batch.append(gene_row)

        if len(sample_batch) >= 50_000:
            flush_samples(conn, sample_batch)
        if len(gene_batch) >= 5_000:
            flush_genes(conn, gene_batch)
        if i % GENE_PROGRESS_EVERY == 0:
            print(f"  processed {i:,}/{len(gene_ids):,} genes...")
            conn.commit()

    flush_samples(conn, sample_batch)
    flush_genes(conn, gene_batch)

    conn.execute(
        """
        INSERT INTO sample_index (dataset_id, sample_id, n_genes, n_outliers)
        SELECT dataset_id, sample_id, COUNT(*), SUM(is_outlier)
        FROM samples
        WHERE dataset_id = ?
        GROUP BY sample_id
        """,
        (dataset_id,),
    )

    stats = conn.execute(
        """
        SELECT
            COUNT(DISTINCT gene_id),
            COUNT(DISTINCT sample_id)
        FROM staging
        """
    ).fetchone()
    n_genes, n_samples = stats

    conn.execute(
        "INSERT INTO datasets (id, label, n_samples, n_genes) VALUES (?,?,?,?)",
        (dataset_id, label, n_samples, n_genes),
    )
    conn.execute("DROP TABLE IF EXISTS staging")
    conn.commit()

    elapsed = time.time() - t0
    print(f"  done: {n_genes:,} genes, {n_samples:,} samples, {row_count:,} rows ({elapsed:.1f}s)")


def main() -> None:
    ap = argparse.ArgumentParser(description="Build OUTRIDER plot SQLite index")
    ap.add_argument("--db", type=Path, default=DB_PATH, help="Output SQLite path")
    args = ap.parse_args()

    args.db.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(args.db)
    try:
        init_db(conn)
        for dataset in DATASETS:
            ingest_dataset(conn, dataset)
    finally:
        conn.close()

    print(f"\nWrote: {args.db}")


if __name__ == "__main__":
    main()
