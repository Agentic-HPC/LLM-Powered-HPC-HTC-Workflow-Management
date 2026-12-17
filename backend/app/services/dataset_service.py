import os
from typing import Dict, List, Tuple

import pandas as pd
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.dataset import Dataset

_DF_CACHE: Dict[Tuple[str, int, int], pd.DataFrame] = {}


def scan_and_register_datasets(db: Session) -> List[Dataset]:
    """
    Walk settings.DATASET_DIR for CSV files and (re)register them in the
    datasets table, refreshing column/row metadata each time.
    """
    registered = []
    dataset_dir = settings.DATASET_DIR
    if not os.path.isdir(dataset_dir):
        return registered

    for fname in sorted(os.listdir(dataset_dir)):
        if not fname.endswith(".csv"):
            continue
        path = os.path.join(dataset_dir, fname).replace("\\", "/")
        name = os.path.splitext(fname)[0]

        df = pd.read_csv(path, nrows=5000)  # sample for schema inference
        columns = [{"name": c, "dtype": str(df[c].dtype)} for c in df.columns]
        with open(path, encoding="utf-8") as f:
            row_count = sum(1 for _ in f) - 1  # minus header

        ds = db.query(Dataset).filter(Dataset.name == name).first()
        if ds is None:
            ds = Dataset(name=name, file_path=path)
            db.add(ds)
        ds.file_path = path
        ds.columns = columns
        ds.row_count = max(row_count, 0)
        registered.append(ds)

    db.commit()
    for ds in registered:
        db.refresh(ds)
    return registered


def load_dataset_df(dataset: Dataset) -> pd.DataFrame:
    path = (dataset.file_path or "").replace("\\", "/")
    if not os.path.exists(path):
        fallback = os.path.join(settings.DATASET_DIR, os.path.basename(path))
        if os.path.exists(fallback):
            path = fallback
    abs_path = os.path.abspath(path)
    st = os.stat(abs_path)
    cache_key = (abs_path, int(st.st_mtime_ns), int(st.st_size))
    cached = _DF_CACHE.get(cache_key)
    if cached is not None:
        return cached.copy(deep=False)
    df = pd.read_csv(abs_path)
    if len(_DF_CACHE) >= 16:
        _DF_CACHE.clear()
    _DF_CACHE[cache_key] = df
    return df.copy(deep=False)


def ensure_default_datasets(db: Session) -> None:
    """Ensure sample CSV datasets exist on disk and are registered with POSIX paths."""
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return

    dataset_dir = settings.DATASET_DIR
    os.makedirs(dataset_dir, exist_ok=True)

    # Normalize any legacy Windows backslash paths in DB so Linux/Docker containers can read them
    dirty = False
    for ds in db.query(Dataset).all():
        if ds.file_path and "\\" in ds.file_path:
            ds.file_path = ds.file_path.replace("\\", "/")
            dirty = True
    if dirty:
        db.commit()

    # Generate default sample datasets if no CSV files exist yet in dataset_dir
    has_csv = any(f.endswith(".csv") for f in os.listdir(dataset_dir))
    if not has_csv:
        try:
            from scripts.generate_datasets import generate_employees, generate_weather
            generate_employees().to_csv(os.path.join(dataset_dir, "employees.csv"), index=False)
            generate_weather().to_csv(os.path.join(dataset_dir, "weather.csv"), index=False)
        except Exception:
            pass

    if any(f.endswith(".csv") for f in os.listdir(dataset_dir)):
        scan_and_register_datasets(db)
