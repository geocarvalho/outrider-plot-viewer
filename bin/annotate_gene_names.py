#!/usr/bin/env python3
"""
annotate_gene_names.py
======================
Add a geneName column (right after geneID) to an OUTRIDER-style results table
by mapping Ensembl gene IDs to HGNC gene symbols.

The geneID column holds versioned Ensembl IDs (e.g. ENSG00000111640.1); the
version suffix is stripped before lookup.

Two mapping backends:
  --method mygene     query mygene.info (online, no big download)   [default]
  --method pyensembl  use a local pyensembl release (offline once installed)

Usage:
    python annotate_gene_names.py results.txt -o results.annotated.txt

    # with pyensembl (after: pyensembl install --release 111 --species homo_sapiens)
    python annotate_gene_names.py results.txt -o out.txt --method pyensembl --release 111

Requires (depending on method):
    pip install mygene          # for --method mygene
    pip install pyensembl       # for --method pyensembl
"""

import argparse
import csv
import sys


def strip_version(gene_id):
    """ENSG00000111640.1 -> ENSG00000111640 (keep _PAR_Y style suffixes out)."""
    core = gene_id.strip()
    # Drop a trailing .<digits> version, but leave things like _PAR_Y intact.
    if "." in core:
        head, _, tail = core.rpartition(".")
        if tail.isdigit():
            return head
    return core


def map_with_mygene(ensembl_ids):
    """Return {ensembl_id_no_version: symbol} using mygene.info (batch query)."""
    try:
        import mygene
    except ImportError:
        sys.exit("Error: mygene not installed. Run: pip install mygene")

    mg = mygene.MyGeneInfo()
    unique = sorted(set(ensembl_ids))
    print(f"Querying mygene.info for {len(unique)} unique Ensembl IDs...")
    res = mg.querymany(unique, scopes="ensembl.gene", fields="symbol",
                       species="human", returnall=True)

    mapping = {}
    for hit in res["out"]:
        q = hit.get("query")
        sym = hit.get("symbol")
        if q and sym and q not in mapping:
            mapping[q] = sym
    n_missing = len(unique) - len(mapping)
    if n_missing:
        print(f"  {n_missing} ID(s) had no symbol (novel/retired) — left blank.")
    return mapping


def map_with_pyensembl(ensembl_ids, release, species="homo_sapiens"):
    """Return {ensembl_id_no_version: symbol} using a local pyensembl release."""
    try:
        from pyensembl import EnsemblRelease
    except ImportError:
        sys.exit("Error: pyensembl not installed. Run: pip install pyensembl")

    data = EnsemblRelease(release, species=species)
    mapping = {}
    n_missing = 0
    for gid in set(ensembl_ids):
        try:
            gene = data.gene_by_id(gid)
            if gene and gene.gene_name:
                mapping[gid] = gene.gene_name
            else:
                n_missing += 1
        except Exception:
            n_missing += 1
    if n_missing:
        print(f"  {n_missing} ID(s) not found in release {release} — left blank.")
    return mapping


def main():
    ap = argparse.ArgumentParser(description="Annotate gene names from Ensembl IDs")
    ap.add_argument("input", help="Input TSV (OUTRIDER results)")
    ap.add_argument("-o", "--out", required=True, help="Output TSV")
    ap.add_argument("--method", choices=["mygene", "pyensembl"], default="mygene")
    ap.add_argument("--release", type=int, default=111,
                    help="Ensembl release for pyensembl (default 111)")
    ap.add_argument("--gene-col", default="geneID",
                    help="Name of the Ensembl ID column (default geneID)")
    ap.add_argument("--name-col", default="geneName",
                    help="Name of the new column to insert (default geneName)")
    args = ap.parse_args()

    # Read the table
    with open(args.input, newline="") as fh:
        reader = csv.reader(fh, delimiter="\t")
        rows = list(reader)
    if not rows:
        sys.exit("Empty input file.")

    header = rows[0]
    if args.gene_col not in header:
        sys.exit(f"Column '{args.gene_col}' not found. Header: {header}")
    gidx = header.index(args.gene_col)

    # Collect version-stripped IDs
    data_rows = rows[1:]
    stripped = [strip_version(r[gidx]) for r in data_rows if len(r) > gidx]

    # Build the mapping
    if args.method == "mygene":
        mapping = map_with_mygene(stripped)
    else:
        mapping = map_with_pyensembl(stripped, args.release)

    # Insert the new column right after geneID
    out_header = header[:gidx + 1] + [args.name_col] + header[gidx + 1:]
    out_rows = [out_header]
    n_annotated = 0
    for r in data_rows:
        if len(r) <= gidx:
            out_rows.append(r)
            continue
        key = strip_version(r[gidx])
        symbol = mapping.get(key, "")
        if symbol:
            n_annotated += 1
        out_rows.append(r[:gidx + 1] + [symbol] + r[gidx + 1:])

    with open(args.out, "w", newline="") as fh:
        writer = csv.writer(fh, delimiter="\t")
        writer.writerows(out_rows)

    print(f"\nAnnotated {n_annotated}/{len(data_rows)} rows.")
    print(f"Wrote: {args.out}")


if __name__ == "__main__":
    main()