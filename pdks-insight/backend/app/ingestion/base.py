"""Kaynak adaptörü sözleşmesi.

Yeni bir kaynak eklemek için (ör. PDKS REST API, SAP SuccessFactors, SQL view):
  1. `DataSource` alt sınıfı yazın, `load()` kanonik şemaya uygun DataFrame döndürsün.
  2. `registry.py` içinde `@register("kind_adi")` ile kaydedin.
  3. `config/sources.yaml` içinde ilgili bloğun `kind` değerini değiştirin.
Hesaplama katmanında hiçbir değişiklik gerekmez.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

import pandas as pd

from app.core.config import Settings


class DataSource(ABC):
    def __init__(self, settings: Settings, **params: Any) -> None:
        self.settings = settings
        self.params = params

    @abstractmethod
    def load(self) -> pd.DataFrame:
        """Kanonik kolon adlarıyla DataFrame döndürür (şema doğrulaması registry'de yapılır)."""

    def describe(self) -> dict[str, Any]:
        return {"kind": type(self).__name__, **{k: v for k, v in self.params.items() if "token" not in k}}
