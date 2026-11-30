"""Genel tablo adaptörleri (Excel/CSV) + REST API iskeleti."""
from __future__ import annotations

import os
from typing import Any

import pandas as pd

from app.ingestion.base import DataSource


def _apply_map(df: pd.DataFrame, column_map: dict[str, str] | None) -> pd.DataFrame:
    if not column_map:
        return df
    # Kanonik adlar zaten varsa dokunma; yoksa eşle
    return df.rename(columns={k: v for k, v in column_map.items() if k in df.columns})


class ExcelTableSource(DataSource):
    """params: path, sheet (ops.), column_map (ops.)"""

    def load(self) -> pd.DataFrame:
        path = self.settings.resolve(self.params["path"])
        df = pd.read_excel(path, sheet_name=self.params.get("sheet", 0), dtype=object)
        return _apply_map(df, self.params.get("column_map"))


class CsvTableSource(DataSource):
    def load(self) -> pd.DataFrame:
        path = self.settings.resolve(self.params["path"])
        df = pd.read_csv(path, dtype=object, sep=self.params.get("sep", ","))
        return _apply_map(df, self.params.get("column_map"))


class RestApiSource(DataSource):
    """API'den veri çekme iskeleti.

    params:
      base_url, endpoint, auth_env (Bearer token'ın okunacağı ortam değişkeni),
      records_path (JSON içinde kayıt listesinin anahtarı, ops.), column_map (ops.),
      query (sabit query parametreleri, ops.)
    Sayfalama/delta yükleme ihtiyacına göre `load` genişletilir.
    """

    def load(self) -> pd.DataFrame:
        import httpx  # opsiyonel bağımlılık

        headers: dict[str, Any] = {}
        if env := self.params.get("auth_env"):
            headers["Authorization"] = f"Bearer {os.environ[env]}"
        url = self.params["base_url"].rstrip("/") + self.params["endpoint"]
        resp = httpx.get(url, headers=headers, params=self.params.get("query"), timeout=60)
        resp.raise_for_status()
        payload = resp.json()
        if rp := self.params.get("records_path"):
            payload = payload[rp]
        return _apply_map(pd.DataFrame(payload), self.params.get("column_map"))
