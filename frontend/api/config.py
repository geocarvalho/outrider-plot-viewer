import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("OUTRIDER_DATA_DIR", ROOT / "data"))
DB_PATH = Path(os.environ.get("OUTRIDER_DB_PATH", DATA_DIR / "outrider.db"))

PADJ_CUTOFF = 0.05
ZSCORE_CUTOFF = 2.0

DATASETS = [
    {
        "id": "blood_a",
        "label": "Blood A",
        "path": DATA_DIR / "blood_a.annotated.tsv",
    },
    {
        "id": "blood_b",
        "label": "Blood B",
        "path": DATA_DIR / "blood_b.annotated.tsv",
    },
    {
        "id": "blood_c",
        "label": "Blood C",
        "path": DATA_DIR / "blood_c.annotated.tsv",
    },
    {
        "id": "fibroblast",
        "label": "Fibroblast",
        "path": DATA_DIR / "fibroblast.annotated.tsv",
    },
    {
        "id": "muscle",
        "label": "Muscle",
        "path": DATA_DIR / "muscle.annotated.tsv",
    },
]
