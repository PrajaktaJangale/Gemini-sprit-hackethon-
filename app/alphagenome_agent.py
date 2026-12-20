"""AlphaGenome variant scorer with live SDK, local JSON cache, and fallback modes."""

from __future__ import annotations

import json
import math
import os
import re
import sys
from pathlib import Path
from typing import Any

CACHE_DIR = (Path(__file__).resolve().parent.parent / "samples" / "cache").resolve()

_VALID_CHROM_RE = re.compile(r"^(?:[1-9]|1[0-9]|2[0-2]|X|Y|M|MT)$", re.IGNORECASE)
_VALID_ALLELE_RE = re.compile(r"^[ACGT]+$", re.IGNORECASE)

FALLBACK_NOTE = (
    "ALPHAGENOME_API_KEY not configured; treated as missing computational evidence"
)


def _normalize_chrom(chrom: str) -> str:
    cleaned = chrom.strip()
    bare = cleaned[3:] if cleaned.lower().startswith("chr") else cleaned
    return f"chr{bare.upper()}"


def _bare_chrom(chrom: str) -> str:
    cleaned = chrom.strip()
    bare = cleaned[3:] if cleaned.lower().startswith("chr") else cleaned
    return bare.upper()


def _fallback_payload() -> dict[str, Any]:
    return {
        "mode": "fallback_no_key",
        "max_abs_score": 0.0,
        "score_type": "unavailable",
        "note": FALLBACK_NOTE,
        "top_effects": [],
    }


def _load_cached_score(chrom: str, pos: int, ref: str, alt: str) -> dict[str, Any] | None:
    """Check samples/cache/<chrom>-<pos>-<ref>-<alt>.json safely inside CACHE_DIR."""
    bare = _bare_chrom(chrom)
    norm = _normalize_chrom(chrom)
    ref_up = ref.strip().upper()
    alt_up = alt.strip().upper()

    if (
        not _VALID_CHROM_RE.match(bare)
        or not isinstance(pos, int)
        or pos <= 0
        or not _VALID_ALLELE_RE.match(ref_up)
        or not _VALID_ALLELE_RE.match(alt_up)
    ):
        return None

    candidates = [
        f"{norm}-{pos}-{ref_up}-{alt_up}.json",
        f"{bare}-{pos}-{ref_up}-{alt_up}.json",
    ]

    for filename in candidates:
        candidate_path = (CACHE_DIR / filename).resolve()
        try:
            candidate_path.relative_to(CACHE_DIR)
        except ValueError:
            continue

        if not candidate_path.is_file():
            continue

        try:
            data = json.loads(candidate_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue

        if not isinstance(data, dict):
            continue

        result = dict(data)
        result["mode"] = "cache"
        result.setdefault("max_abs_score", 0.0)
        result.setdefault("score_type", "cached")
        result.setdefault("top_effects", [])
        return result

    return None


def _import_alphagenome():
    """Import AlphaGenome SDK modules if installed; otherwise return None."""
    try:
        from alphagenome.data import genome  # type: ignore[import-not-found]
    except ImportError:
        return None

    try:
        from alphagenome.models import dna_client, variant_scorers  # type: ignore[import-not-found]
        return genome, dna_client, variant_scorers
    except ImportError:
        try:
            from alphagenome.models.v2 import dna_client, variant_scorers  # type: ignore[import-not-found]
            return genome, dna_client, variant_scorers
        except ImportError:
            return None


def _score_live(
    api_key: str,
    chrom: str,
    pos: int,
    ref: str,
    alt: str,
) -> dict[str, Any] | None:
    """Invoke live AlphaGenome dna_client when installed and ALPHAGENOME_API_KEY is set."""
    sdk = _import_alphagenome()
    if sdk is None:
        return None

    genome, dna_client, variant_scorers = sdk
    norm_chrom = _normalize_chrom(chrom)
    ref_up = ref.strip().upper()
    alt_up = alt.strip().upper()

    dna_model = dna_client.create(api_key)
    variant = genome.Variant(
        chromosome=norm_chrom,
        position=pos,
        reference_bases=ref_up,
        alternate_bases=alt_up,
    )
    seq_len = getattr(dna_client, "SEQUENCE_LENGTH_1MB", 1048576)
    interval = variant.reference_interval.resize(seq_len)

    recommended = getattr(variant_scorers, "RECOMMENDED_VARIANT_SCORERS", None)
    scorers = list(recommended.values()) if isinstance(recommended, dict) else ()

    import inspect
    score_params = inspect.signature(dna_model.score_variant).parameters
    score_kwargs: dict[str, Any] = {
        "interval": interval,
        "variant": variant,
    }
    if "condition" in score_params:
        score_kwargs["condition"] = os.environ.get(
            "ALPHAGENOME_CONDITION", "UBERON:0000178_CL:0001054"
        )
        if isinstance(recommended, dict) and "SC_GENE_EXPRESSION" in recommended:
            score_kwargs["variant_scorers"] = [recommended["SC_GENE_EXPRESSION"]]
    else:
        score_kwargs["variant_scorers"] = scorers

    variant_scores = dna_model.score_variant(**score_kwargs)

    df = variant_scorers.tidy_scores(variant_scores)
    records = df.to_dict(orient="records") if hasattr(df, "to_dict") else []

    score_type = "quantile_score"
    scored_rows: list[tuple[float, dict[str, Any]]] = []
    for row in records:
        q_val = row.get("quantile_score")
        r_val = row.get("raw_score")
        metric = q_val if isinstance(q_val, (int, float)) and math.isfinite(q_val) else None
        if metric is None and isinstance(r_val, (int, float)) and math.isfinite(r_val):
            metric = r_val
            score_type = "raw_score"
        if metric is None:
            continue
        scored_rows.append((abs(float(metric)), row))

    scored_rows.sort(key=lambda pair: pair[0], reverse=True)
    max_abs_score = round(scored_rows[0][0], 6) if scored_rows else 0.0

    top_effects: list[dict[str, Any]] = []
    for _, row in scored_rows[:5]:
        top_effects.append(
            {
                "output_type": str(row.get("output_type") or ""),
                "gene_symbol": str(row.get("gene_symbol") or row.get("gene_name") or ""),
                "track_name": str(row.get("track_name") or row.get("biosample_name") or ""),
                "ontology_curie": str(row.get("ontology_curie") or ""),
                "raw_score": (
                    float(row["raw_score"])
                    if isinstance(row.get("raw_score"), (int, float))
                    and math.isfinite(row["raw_score"])
                    else None
                ),
                "quantile_score": (
                    float(row["quantile_score"])
                    if isinstance(row.get("quantile_score"), (int, float))
                    and math.isfinite(row["quantile_score"])
                    else None
                ),
            }
        )

    return {
        "mode": "live",
        "max_abs_score": max_abs_score,
        "score_type": score_type,
        "top_effects": top_effects,
    }


def score(chrom: str, pos: int, ref: str, alt: str) -> dict[str, Any]:
    """Score a variant via live AlphaGenome SDK, local cache, or deterministic fallback."""
    bare = _bare_chrom(chrom)
    ref_up = ref.strip().upper()
    alt_up = alt.strip().upper()

    if (
        not _VALID_CHROM_RE.match(bare)
        or not isinstance(pos, int)
        or pos <= 0
        or not _VALID_ALLELE_RE.match(ref_up)
        or not _VALID_ALLELE_RE.match(alt_up)
    ):
        return _fallback_payload()

    api_key = (
        os.environ.get("ALPHAGENOME_API_KEY")
        or os.environ.get("ALPHA_GENOME_API_KEY")
        or ""
    ).strip()
    if api_key:
        try:
            live_result = _score_live(api_key, chrom, pos, ref_up, alt_up)
            if live_result is not None:
                return live_result
        except Exception:
            # Fall through to cache or deterministic fallback if live SDK fails.
            pass

    cached = _load_cached_score(chrom, pos, ref_up, alt_up)
    if cached is not None:
        return cached

    return _fallback_payload()


if __name__ == "__main__":
    if len(sys.argv) != 5:
        print(json.dumps(_fallback_payload()))
        sys.exit(0)
    try:
        cli_chrom = sys.argv[1]
        cli_pos = int(sys.argv[2])
        cli_ref = sys.argv[3]
        cli_alt = sys.argv[4]
        print(json.dumps(score(cli_chrom, cli_pos, cli_ref, cli_alt)))
    except ValueError:
        print(json.dumps(_fallback_payload()))
