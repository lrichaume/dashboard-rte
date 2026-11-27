"""Generateur de donnees factices au format des fichiers du client (format long).

Hypotheses de cardinalite (a remplacer par les vraies quand on les aura) :
- 12 metriques, 80 lieux, jusqu'a 15 variantes de breakdown_properties selon la metrique
- variante "scenario" : 200 scenarios, pas horaire sur un an (8760 dates)
- variante "agregee" : 4 statistiques (exp, std, min, max), memes dates
Les lignes sont triees par serie, puis scenario (ou statistique), puis date,
comme une sortie de simulation (l'ordre influence beaucoup la compression Parquet).

Usage : python gen.py --rows 10_000_000 --variant scenario --out data/s10M --formats parquet,csv
"""

import argparse
import math
import time
from pathlib import Path

import polars as pl

METRICS = [
    ("FLOW_LIN", "link", False),
    ("MRG_PRICE", "node", False),
    ("GENERATION_BY_TECHNOLOGY", "node", True),
    ("CONSUMPTION", "node", False),
    ("STORAGE_LEVEL", "node", True),
    ("CURTAILMENT", "node", True),
    ("UNSERVED_ENERGY", "node", False),
    ("EMISSIONS", "node", True),
    ("CAPACITY_FACTOR", "node", True),
    ("IMPORT", "node", False),
    ("EXPORT", "node", False),
    ("RESERVE_UP", "node", True),
]
FE_TYPES = ["oil", "gas", "coal", "nuclear", "p2g", "v2g", "run_of_river", "wind offshore",
            "wind onshore", "solar", "biomass", "lake", "pumped_storage", "battery", "dsr"]
COUNTRIES = ["fr", "de", "es", "it", "uk", "ch", "be", "nl", "at", "pt", "pl", "cz", "dk", "se",
             "no", "fi", "ie", "al", "gr", "hu"]


def build_series() -> pl.DataFrame:
    """Une ligne par serie (metric_id, metric_location, breakdown_properties)."""
    nodes = [f"{c}_node" for c in COUNTRIES] + [f"v_me_h2_{k}_{c}_node" for k in ("short", "long") for c in COUNTRIES[:20]]
    links = [f"{a}_{b}_link" for i, a in enumerate(COUNTRIES) for b in COUNTRIES[i + 1:i + 3]]
    rows = []
    for metric, kind, has_bd in METRICS:
        locs = links[:80] if kind == "link" else nodes[:60]
        bds = [f"{{(fe_type,{t}),(carrier,electricity)}}" for t in FE_TYPES] if has_bd else ["{}"]
        for loc in locs:
            for bd in bds:
                rows.append((metric, loc, bd))
    return pl.DataFrame(rows, schema=["metric_id", "metric_location", "breakdown_properties"], orient="row")


def generate_chunk(series: pl.DataFrame, start: int, stop: int, variant: str, order: str = "sorted") -> pl.DataFrame:
    n_dates = 8760
    n_inner = 200 if variant == "scenario" else 4
    per_series = n_inner * n_dates
    idx = pl.int_range(start, stop, dtype=pl.Int64, eager=True).alias("i")
    if order == "sorted":
        df = pl.DataFrame(idx).with_columns(
            (pl.col("i") // per_series % series.height).alias("s"),
            (pl.col("i") // n_dates % n_inner).alias("inner"),
            (pl.col("i") % n_dates).alias("t"),
        )
    else:  # lignes dans un ordre aleatoire : pire cas pour la compression
        df = pl.DataFrame(idx).with_columns(
            (pl.col("i").hash(11) % series.height).cast(pl.Int64).alias("s"),
            (pl.col("i").hash(12) % n_inner).cast(pl.Int64).alias("inner"),
            (pl.col("i").hash(13) % n_dates).cast(pl.Int64).alias("t"),
        )
    df = df.join(series.with_row_index("s").with_columns(pl.col("s").cast(pl.Int64)), on="s", how="left", maintain_order="left")
    # valeur : niveau par serie * profil journalier * bruit, arrondie en float32 comme les fichiers du client
    noise = (pl.struct("i").hash(42) % 10_000).cast(pl.Float64) / 10_000.0
    level = (pl.col("s").hash(7) % 500_000).cast(pl.Float64)
    profile = 1.0 + 0.3 * (2 * math.pi * pl.col("t").cast(pl.Float64) / 24).sin()
    value = (level * profile * (0.8 + 0.4 * noise)).cast(pl.Float32).cast(pl.Float64)
    # environ 15 % de series nulles (ex. technologie absente d'un pays)
    value = pl.when(pl.col("s").hash(3) % 100 < 15).then(0.0).otherwise(value)
    date = pl.datetime(2026, 1, 1) + pl.duration(hours=pl.col("t"))
    if variant == "scenario":
        out = df.select(
            "metric_id", "metric_location", "breakdown_properties",
            date.alias("view_date"),
            pl.col("inner").cast(pl.Int64).alias("scenario_id"),
            value.alias("metric_value"),
            pl.lit(False).alias("scenario_aggregation"),
            pl.lit(None, dtype=pl.String).alias("scenario_stat"),
        )
    else:
        stats = pl.Series(["exp", "std", "min", "max"])
        out = df.select(
            "metric_id", "metric_location", "breakdown_properties",
            date.alias("view_date"),
            pl.col("inner").replace_strict(list(range(4)), stats.to_list(), return_dtype=pl.String).alias("scenario_stat"),
            pl.when(pl.col("inner") == 1).then(value * 0.01).otherwise(value).alias("metric_value"),
            pl.lit(None, dtype=pl.Int64).alias("scenario_id"),
            pl.lit(True).alias("scenario_aggregation"),
        )
    return out


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--rows", type=lambda s: int(s.replace("_", "")), required=True)
    p.add_argument("--variant", choices=["scenario", "aggregated"], default="scenario")
    p.add_argument("--out", required=True, help="prefixe de sortie, sans extension")
    p.add_argument("--formats", default="parquet")
    p.add_argument("--chunk", type=int, default=5_000_000)
    p.add_argument("--compression", default="zstd")
    p.add_argument("--order", choices=["sorted", "random"], default="sorted")
    a = p.parse_args()
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    series = build_series()
    formats = a.formats.split(",")
    t0 = time.perf_counter()
    import pyarrow.parquet as pq
    writer = None
    csv_f = open(f"{out}.csv", "wb") if "csv" in formats else None
    for k, start in enumerate(range(0, a.rows, a.chunk)):
        chunk = generate_chunk(series, start, min(start + a.chunk, a.rows), a.variant, a.order)
        if "parquet" in formats:
            tbl = chunk.to_arrow()
            if writer is None:
                writer = pq.ParquetWriter(f"{out}.parquet", tbl.schema, compression=a.compression)
            writer.write_table(tbl, row_group_size=1_000_000)
        if csv_f is not None:
            chunk.write_csv(csv_f, include_header=(k == 0), datetime_format="%Y-%m-%dT%H:%M:%S%.6f")
    if writer is not None:
        writer.close()
    if csv_f is not None:
        csv_f.close()
    print(f"{a.rows} lignes, {series.height} series, {time.perf_counter() - t0:.1f} s")


if __name__ == "__main__":
    main()
