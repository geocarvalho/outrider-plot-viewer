import csv
import io
import re
import sqlite3
from contextlib import contextmanager
from typing import Any

from api.config import DB_PATH

_SAMPLE_OUTLIER_WHERE = """
    WHERE s.sample_id LIKE ? COLLATE NOCASE
      AND s.is_outlier = 1
"""

_SAMPLE_OUTLIER_SELECT = f"""
    SELECT
        s.sample_id,
        s.dataset_id,
        d.label AS dataset_label,
        s.gene_id,
        g.gene_name,
        s.normcounts,
        s.mean_corrected,
        s.padjust,
        s.z_score,
        s.l2fc,
        s.expr_rank
    FROM samples s
    JOIN genes g
      ON g.dataset_id = s.dataset_id AND g.gene_id = s.gene_id
    JOIN datasets d ON d.id = s.dataset_id
    {_SAMPLE_OUTLIER_WHERE}
    ORDER BY s.padjust ASC, g.gene_name, s.gene_id
"""

_SAMPLE_OUTLIER_CSV_HEADER = [
    "dataset",
    "datasetLabel",
    "sampleId",
    "geneName",
    "geneId",
    "normcounts",
    "meanCorrected",
    "padjust",
    "zScore",
    "l2fc",
    "exprRank",
]


def strip_version(gene_id: str) -> str:
    core = gene_id.strip()
    if "." in core:
        head, _, tail = core.rpartition(".")
        if tail.isdigit():
            return head
    return core


def expected_count(raw_count: float | None, l2fc: float) -> float | None:
    """Expected count of a sample, recovered from its raw count and l2fc.

    OUTRIDER defines l2fc = log2(raw + 1) - log2(expected + 1), where expected is
    normalizationFactors(ods). Its tables round l2fc to 2 decimals by default,
    so expected + 1 is accurate to about 0.35%.
    """
    if raw_count is None:
        return None
    return round(max((raw_count + 1) / 2**l2fc - 1, 0), 2)


class IndexOutdatedError(Exception):
    """The SQLite index is too old for the volcano and outliers-per-sample plots."""


@contextmanager
def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def list_datasets() -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, label, n_samples, n_genes FROM datasets ORDER BY label"
        ).fetchall()
    return [dict(r) for r in rows]


def search_genes(dataset_id: str, query: str, limit: int = 20) -> list[dict[str, Any]]:
    q = query.strip()
    if not q:
        return []

    pattern = f"{q}%"
    stripped = strip_version(q)

    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT gene_id, gene_name, n_outliers, min_padj
            FROM genes
            WHERE dataset_id = ?
              AND (
                    gene_name LIKE ? COLLATE NOCASE
                 OR gene_id LIKE ?
                 OR gene_id LIKE ?
              )
            ORDER BY
                CASE
                    WHEN gene_name = ? COLLATE NOCASE THEN 0
                    WHEN gene_name LIKE ? COLLATE NOCASE THEN 1
                    WHEN gene_id = ? THEN 2
                    ELSE 3
                END,
                n_outliers DESC,
                min_padj ASC,
                gene_name,
                gene_id
            LIMIT ?
            """,
            (
                dataset_id,
                pattern,
                pattern,
                f"{stripped}%",
                q,
                pattern,
                q,
                limit,
            ),
        ).fetchall()
    return [dict(r) for r in rows]


def search_genes_all(query: str, limit: int = 20) -> list[dict[str, Any]]:
    q = query.strip()
    if not q:
        return []

    pattern = f"{q}%"
    stripped = strip_version(q)

    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT
                MIN(gene_id) AS gene_id,
                MAX(gene_name) AS gene_name,
                SUM(n_outliers) AS n_outliers,
                MIN(min_padj) AS min_padj,
                COUNT(DISTINCT dataset_id) AS n_datasets
            FROM genes
            WHERE gene_name LIKE ? COLLATE NOCASE
               OR gene_id LIKE ?
               OR gene_id LIKE ?
            GROUP BY CASE
                WHEN gene_name != '' THEN gene_name
                ELSE gene_id
            END
            ORDER BY
                CASE
                    WHEN MAX(gene_name) = ? COLLATE NOCASE THEN 0
                    WHEN MAX(gene_name) LIKE ? COLLATE NOCASE THEN 1
                    WHEN MIN(gene_id) = ? THEN 2
                    ELSE 3
                END,
                SUM(n_outliers) DESC,
                MIN(min_padj) ASC,
                MAX(gene_name),
                MIN(gene_id)
            LIMIT ?
            """,
            (
                pattern,
                pattern,
                f"{stripped}%",
                q,
                pattern,
                q,
                limit,
            ),
        ).fetchall()
    return [dict(r) for r in rows]


def get_sample_outliers(
    sample: str,
    limit: int = 50,
    offset: int = 0,
    include_total: bool = True,
) -> dict[str, Any]:
    q = sample.strip()
    if not q:
        return {"total": 0, "limit": limit, "offset": offset, "rows": []}

    pattern = f"{q}%"

    with get_conn() as conn:
        if limit == 0:
            rows = conn.execute(_SAMPLE_OUTLIER_SELECT, (pattern,)).fetchall()
            row_dicts = [_sample_outlier_row(r) for r in rows]
            return {
                "total": len(row_dicts),
                "limit": 0,
                "offset": 0,
                "rows": row_dicts,
            }

        total: int | None = None
        if include_total:
            total = conn.execute(
                f"""
                SELECT COUNT(*) AS n
                FROM samples s
                {_SAMPLE_OUTLIER_WHERE}
                """,
                (pattern,),
            ).fetchone()["n"]

        rows = conn.execute(
            f"{_SAMPLE_OUTLIER_SELECT} LIMIT ? OFFSET ?",
            (pattern, limit, offset),
        ).fetchall()

    result: dict[str, Any] = {
        "limit": limit,
        "offset": offset,
        "rows": [_sample_outlier_row(r) for r in rows],
    }
    if include_total and total is not None:
        result["total"] = total
    return result


def _sample_outlier_row(r: sqlite3.Row) -> dict[str, Any]:
    return {
        "sampleId": r["sample_id"],
        "dataset": r["dataset_id"],
        "datasetLabel": r["dataset_label"],
        "geneId": r["gene_id"],
        "geneName": r["gene_name"] or r["gene_id"],
        "normcounts": r["normcounts"],
        "meanCorrected": r["mean_corrected"],
        "padjust": r["padjust"],
        "zScore": r["z_score"],
        "l2fc": r["l2fc"],
        "exprRank": r["expr_rank"],
    }


def export_sample_outliers_csv(sample: str) -> tuple[str, str]:
    q = sample.strip()
    safe_name = re.sub(r"[^\w\-]+", "_", q)[:80] or "sample"
    filename = f"outliers_{safe_name}.csv"

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(_SAMPLE_OUTLIER_CSV_HEADER)

    if q:
        pattern = f"{q}%"
        with get_conn() as conn:
            rows = conn.execute(_SAMPLE_OUTLIER_SELECT, (pattern,)).fetchall()
        for r in rows:
            writer.writerow(
                [
                    r["dataset_id"],
                    r["dataset_label"],
                    r["sample_id"],
                    r["gene_name"] or r["gene_id"],
                    r["gene_id"],
                    r["normcounts"],
                    r["mean_corrected"],
                    r["padjust"],
                    r["z_score"],
                    r["l2fc"],
                    r["expr_rank"],
                ]
            )

    return filename, output.getvalue()


def get_plots_for_gene(gene: str) -> list[dict[str, Any]]:
    plots: list[dict[str, Any]] = []
    for dataset in list_datasets():
        label = dataset["label"]
        dataset_id = dataset["id"]
        gene_id = resolve_gene_id(dataset_id, gene)
        if not gene_id:
            plots.append(
                {
                    "dataset": dataset_id,
                    "datasetLabel": label,
                    "missing": True,
                }
            )
            continue
        plot = get_plot_data(dataset_id, gene_id)
        if plot:
            plot["datasetLabel"] = label
            plot["missing"] = False
            plots.append(plot)
        else:
            plots.append(
                {
                    "dataset": dataset_id,
                    "datasetLabel": label,
                    "missing": True,
                }
            )
    return plots


def resolve_gene_id(dataset_id: str, gene: str) -> str | None:
    g = gene.strip()
    if not g:
        return None

    stripped = strip_version(g)

    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT gene_id FROM genes
            WHERE dataset_id = ?
              AND (
                    gene_name = ? COLLATE NOCASE
                 OR gene_id = ?
                 OR gene_id LIKE ?
              )
            ORDER BY
                CASE
                    WHEN gene_name = ? COLLATE NOCASE THEN 0
                    WHEN gene_id = ? THEN 1
                    ELSE 2
                END
            LIMIT 1
            """,
            (dataset_id, g, g, f"{stripped}.%", g, g),
        ).fetchone()
    return row["gene_id"] if row else None


def get_plot_data(dataset_id: str, gene_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        gene_row = conn.execute(
            """
            SELECT gene_id, gene_name, n_outliers
            FROM genes
            WHERE dataset_id = ? AND gene_id = ?
            """,
            (dataset_id, gene_id),
        ).fetchone()
        if not gene_row:
            return None

        # Indexes built by older versions may lack these columns.
        columns = {r["name"] for r in conn.execute("PRAGMA table_info(samples)")}
        p_value = "p_value" if "p_value" in columns else "NULL"
        raw_count = "raw_count" if "raw_count" in columns else "NULL"
        rows = conn.execute(
            f"""
            SELECT
                sample_id, normcounts, mean_corrected, padjust, z_score,
                l2fc, is_outlier, expr_rank, {p_value} AS p_value,
                {raw_count} AS raw_count
            FROM samples
            WHERE dataset_id = ? AND gene_id = ?
            ORDER BY expr_rank ASC
            """,
            (dataset_id, gene_id),
        ).fetchall()

    if not rows:
        return None

    mean_corrected = rows[0]["mean_corrected"]
    points = []
    for r in rows:
        normcounts = r["normcounts"]
        points.append(
            {
                "sampleId": r["sample_id"],
                "rank": r["expr_rank"],
                "normcounts": normcounts,
                "y": normcounts + 1,
                "meanCorrected": r["mean_corrected"],
                "padjust": r["padjust"],
                "zScore": r["z_score"],
                "l2fc": r["l2fc"],
                "isOutlier": bool(r["is_outlier"]),
                "pValue": r["p_value"],
                "rawCount": r["raw_count"],
                "expectedCount": expected_count(r["raw_count"], r["l2fc"]),
            }
        )

    return {
        "dataset": dataset_id,
        "geneId": gene_row["gene_id"],
        "geneName": gene_row["gene_name"] or gene_row["gene_id"],
        "meanCorrected": mean_corrected,
        "nOutliers": gene_row["n_outliers"],
        "points": points,
    }


def _require_sample_index(conn: sqlite3.Connection) -> None:
    columns = {r["name"] for r in conn.execute("PRAGMA table_info(samples)")}
    has_index = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sample_index'"
    ).fetchone()
    if "p_value" not in columns or not has_index:
        raise IndexOutdatedError(
            "This plot needs an updated index. Run: python bin/build_plot_db.py"
        )


def get_outliers_per_sample() -> list[dict[str, Any]]:
    """Outlier count of every sample, by dataset, from fewest to most."""
    with get_conn() as conn:
        _require_sample_index(conn)
        rows = conn.execute(
            """
            SELECT s.dataset_id, d.label, s.sample_id, s.n_genes, s.n_outliers
            FROM sample_index s
            JOIN datasets d ON d.id = s.dataset_id
            ORDER BY d.label, s.dataset_id, s.n_outliers, s.sample_id
            """
        ).fetchall()
    datasets: dict[str, dict[str, Any]] = {}
    for r in rows:
        entry = datasets.setdefault(
            r["dataset_id"],
            {"dataset": r["dataset_id"], "datasetLabel": r["label"], "samples": []},
        )
        entry["samples"].append(
            {
                "sampleId": r["sample_id"],
                "nGenes": r["n_genes"],
                "nOutliers": r["n_outliers"],
            }
        )
    return list(datasets.values())


def search_samples(query: str, limit: int = 500) -> list[dict[str, Any]]:
    """List samples by ID prefix, including samples without outliers."""
    q = query.strip()
    if not q:
        return []
    with get_conn() as conn:
        _require_sample_index(conn)
        rows = conn.execute(
            """
            SELECT s.sample_id, s.dataset_id, d.label, s.n_genes, s.n_outliers
            FROM sample_index s
            JOIN datasets d ON d.id = s.dataset_id
            WHERE s.sample_id LIKE ? COLLATE NOCASE
            ORDER BY s.sample_id, d.label
            LIMIT ?
            """,
            (f"{q}%", limit),
        ).fetchall()
    return [
        {
            "sampleId": r["sample_id"],
            "dataset": r["dataset_id"],
            "datasetLabel": r["label"],
            "nGenes": r["n_genes"],
            "nOutliers": r["n_outliers"],
        }
        for r in rows
    ]


def get_volcano_data(dataset_id: str, sample_id: str) -> dict[str, Any] | None:
    """All genes with a p-value for one sample; sample_id must match exactly."""
    with get_conn() as conn:
        _require_sample_index(conn)
        sample = conn.execute(
            """
            SELECT s.sample_id, d.label
            FROM sample_index s
            JOIN datasets d ON d.id = s.dataset_id
            WHERE s.dataset_id = ? AND s.sample_id = ?
            """,
            (dataset_id, sample_id),
        ).fetchone()
        if not sample:
            return None
        rows = conn.execute(
            """
            SELECT s.gene_id, g.gene_name, s.p_value, s.padjust,
                   s.z_score, s.l2fc, s.is_outlier
            FROM samples s
            JOIN genes g
              ON g.dataset_id = s.dataset_id AND g.gene_id = s.gene_id
            WHERE s.sample_id = ? AND s.dataset_id = ? AND s.p_value IS NOT NULL
            ORDER BY s.p_value, s.gene_id
            """,
            (sample_id, dataset_id),
        ).fetchall()
    return {
        "dataset": dataset_id,
        "datasetLabel": sample["label"],
        "sampleId": sample["sample_id"],
        "points": [
            {
                "geneId": r["gene_id"],
                "geneName": r["gene_name"] or r["gene_id"],
                "pValue": r["p_value"],
                "padjust": r["padjust"],
                "zScore": r["z_score"],
                "l2fc": r["l2fc"],
                "isOutlier": bool(r["is_outlier"]),
            }
            for r in rows
        ],
    }
