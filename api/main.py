from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from api import db

app = FastAPI(title="OUTRIDER Plot Viewer API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(db.IndexOutdatedError)
def index_outdated(_request: Request, exc: db.IndexOutdatedError):
    return JSONResponse(status_code=409, content={"detail": str(exc)})


@app.get("/api/datasets")
def datasets():
    return db.list_datasets()


@app.get("/api/genes")
def genes(
    q: str = Query("", description="Gene symbol or Ensembl ID prefix"),
    dataset: str | None = Query(None, description="Optional dataset id"),
    limit: int = Query(20, ge=1, le=100),
):
    if dataset:
        return db.search_genes(dataset, q, limit)
    return db.search_genes_all(q, limit)


@app.get("/api/plots")
def plots(
    gene: str = Query(..., description="Gene symbol or Ensembl ID"),
):
    results = db.get_plots_for_gene(gene)
    if not results or all(r.get("missing") for r in results):
        raise HTTPException(status_code=404, detail=f"Gene not found: {gene}")
    return results


@app.get("/api/plot")
def plot(
    dataset: str = Query(..., description="Dataset id"),
    gene: str = Query(..., description="Gene symbol or Ensembl ID"),
):
    gene_id = db.resolve_gene_id(dataset, gene)
    if not gene_id:
        raise HTTPException(status_code=404, detail=f"Gene not found: {gene}")

    data = db.get_plot_data(dataset, gene_id)
    if not data:
        raise HTTPException(status_code=404, detail=f"No plot data for {gene}")

    return data


@app.get("/api/samples")
def samples(
    q: str = Query(..., min_length=1, description="Sample ID prefix"),
    limit: int = Query(500, ge=1, le=5_000),
):
    return db.search_samples(q, limit)


@app.get("/api/outliers-per-sample")
def outliers_per_sample():
    return db.get_outliers_per_sample()


@app.get("/api/volcano")
def volcano(
    dataset: str = Query(..., description="Dataset id"),
    sample: str = Query(..., description="Full sample ID"),
):
    data = db.get_volcano_data(dataset, sample)
    if not data:
        raise HTTPException(status_code=404, detail=f"Sample not found: {sample}")
    return data


@app.get("/api/sample-outliers")
def sample_outliers(
    sample: str = Query(..., min_length=1, description="Sample ID prefix"),
    limit: int = Query(50, ge=0, le=50_000, description="Page size; 0 returns all rows"),
    offset: int = Query(0, ge=0),
    include_total: bool = Query(True, description="Include total count (skip for faster paging)"),
):
    return db.get_sample_outliers(
        sample,
        limit=limit,
        offset=offset,
        include_total=include_total,
    )


@app.get("/api/sample-outliers/export")
def sample_outliers_export(
    sample: str = Query(..., min_length=1, description="Sample ID prefix"),
):
    filename, csv_content = db.export_sample_outliers_csv(sample)
    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
