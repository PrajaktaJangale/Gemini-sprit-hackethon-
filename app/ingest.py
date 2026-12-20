"""GRCh38 VCF parsing and live ClinVar / gnomAD r4 evidence ingestion."""

from __future__ import annotations

import re
from typing import Any

import httpx

CLINVAR_ESEARCH_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
CLINVAR_ESUMMARY_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi"
GNOMAD_API_URL = "https://gnomad.broadinstitute.org/api"
GNOMAD_DATASET = "gnomad_r4"

_VALID_CHROM_RE = re.compile(r"^(?:[1-9]|1[0-9]|2[0-2]|X|Y|M|MT)$", re.IGNORECASE)
_VALID_ALLELE_RE = re.compile(r"^[ACGT]+$", re.IGNORECASE)

_GNOMAD_QUERY = """
query VariantEvidence($variantId: String!) {
  variant(variantId: $variantId, dataset: gnomad_r4) {
    variant_id
    genome {
      ac
      an
      af
    }
    exome {
      ac
      an
      af
    }
  }
}
"""


def _normalize_chrom(chrom: str) -> str:
    """Return chromosome formatted with a 'chr' prefix (e.g., '17' -> 'chr17')."""
    cleaned = chrom.strip()
    if cleaned.lower().startswith("chr"):
        return f"chr{cleaned[3:].upper()}"
    return f"chr{cleaned.upper()}"


def _bare_chrom(chrom: str) -> str:
    """Return chromosome without 'chr' prefix (e.g., 'chr17' -> '17')."""
    cleaned = chrom.strip()
    bare = cleaned[3:] if cleaned.lower().startswith("chr") else cleaned
    return bare.upper()


def parse_vcf(text: str, limit: int = 5) -> list[dict[str, Any]]:
    """Parse GRCh38 tab-separated VCF rows and prepend 'chr' when missing."""
    if limit <= 0:
        return []

    variants: list[dict[str, Any]] = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue

        cols = raw_line.rstrip("\r\n").split("\t")
        if len(cols) < 5:
            continue

        chrom = _normalize_chrom(cols[0])
        try:
            pos = int(cols[1])
        except ValueError:
            continue
        if pos <= 0:
            continue

        var_id = cols[2].strip() if cols[2].strip() else "."
        ref = cols[3].strip().upper()
        alts = [a.strip().upper() for a in cols[4].split(",") if a.strip()]
        qual = cols[5].strip() if len(cols) > 5 and cols[5].strip() else "."
        filt = cols[6].strip() if len(cols) > 6 and cols[6].strip() else "."
        info = cols[7].strip() if len(cols) > 7 and cols[7].strip() else "."

        for alt in alts:
            variants.append(
                {
                    "chrom": chrom,
                    "pos": pos,
                    "id": var_id,
                    "ref": ref,
                    "alt": alt,
                    "qual": qual,
                    "filter": filt,
                    "info": info,
                }
            )
            if len(variants) >= limit:
                return variants

    return variants


def clinvar(chrom: str, pos: int, timeout: float = 10.0) -> dict[str, Any]:
    """Query NCBI E-utilities esearch + esummary for ClinVar GRCh38 records."""
    bare = _bare_chrom(chrom)
    if not _VALID_CHROM_RE.match(bare) or not isinstance(pos, int) or pos <= 0:
        return {
            "source": "clinvar",
            "query": f"{chrom}:{pos}",
            "count": 0,
            "records": [],
            "error": "Invalid GRCh38 chromosome or position.",
        }

    term = f"{bare}[chr] AND {pos}[chrpos38]"
    try:
        with httpx.Client(timeout=timeout) as client:
            search_resp = client.get(
                CLINVAR_ESEARCH_URL,
                params={
                    "db": "clinvar",
                    "term": term,
                    "retmode": "json",
                    "retmax": 10,
                },
            )
            search_resp.raise_for_status()
            search_data = search_resp.json()

            esearch_result = search_data.get("esearchresult", {})
            id_list = [str(x) for x in esearch_result.get("idlist", []) if str(x).isdigit()]
            total_count = int(esearch_result.get("count", len(id_list)) or 0)

            if not id_list:
                return {
                    "source": "clinvar",
                    "query": term,
                    "count": total_count,
                    "records": [],
                    "error": None,
                }

            summary_resp = client.get(
                CLINVAR_ESUMMARY_URL,
                params={
                    "db": "clinvar",
                    "id": ",".join(id_list),
                    "retmode": "json",
                },
            )
            summary_resp.raise_for_status()
            summary_data = summary_resp.json()

        result_map = summary_data.get("result", {})
        records: list[dict[str, Any]] = []
        for uid in id_list:
            entry = result_map.get(uid)
            if not isinstance(entry, dict):
                continue

            germline = entry.get("germline_classification") or {}
            variation_set = entry.get("variation_set") or []
            first_var = variation_set[0] if variation_set and isinstance(variation_set[0], dict) else {}
            genes = [
                g.get("symbol")
                for g in (entry.get("genes") or [])
                if isinstance(g, dict) and g.get("symbol")
            ]
            traits = [
                t.get("trait_name")
                for t in (germline.get("trait_set") or [])
                if isinstance(t, dict) and t.get("trait_name")
            ]

            records.append(
                {
                    "uid": uid,
                    "accession": entry.get("accession_version") or entry.get("accession") or "",
                    "title": entry.get("title") or "",
                    "genes": genes,
                    "canonical_spdi": first_var.get("canonical_spdi") or "",
                    "clinical_significance": germline.get("description") or "Not provided",
                    "review_status": germline.get("review_status") or "",
                    "last_evaluated": germline.get("last_evaluated") or "",
                    "traits": traits,
                }
            )

        return {
            "source": "clinvar",
            "query": term,
            "count": total_count,
            "records": records,
            "error": None,
        }
    except httpx.HTTPError as exc:
        return {
            "source": "clinvar",
            "query": term,
            "count": 0,
            "records": [],
            "error": f"ClinVar request failed: {exc}",
        }
    except ValueError as exc:
        return {
            "source": "clinvar",
            "query": term,
            "count": 0,
            "records": [],
            "error": f"ClinVar JSON parse failed: {exc}",
        }


def gnomad(
    chrom: str,
    pos: int,
    ref: str,
    alt: str,
    timeout: float = 10.0,
) -> dict[str, Any]:
    """Query gnomAD GraphQL API (dataset gnomad_r4) for genome and exome ac/an/af."""
    bare = _bare_chrom(chrom)
    ref_up = ref.strip().upper()
    alt_up = alt.strip().upper()
    variant_id = f"{bare}-{pos}-{ref_up}-{alt_up}"

    if (
        not _VALID_CHROM_RE.match(bare)
        or not isinstance(pos, int)
        or pos <= 0
        or not _VALID_ALLELE_RE.match(ref_up)
        or not _VALID_ALLELE_RE.match(alt_up)
    ):
        return {
            "source": "gnomad",
            "dataset": GNOMAD_DATASET,
            "variant_id": variant_id,
            "found": False,
            "genome": None,
            "exome": None,
            "error": "Invalid variant coordinates or alleles for gnomAD query.",
        }

    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                GNOMAD_API_URL,
                json={
                    "query": _GNOMAD_QUERY,
                    "variables": {"variantId": variant_id},
                },
            )
            resp.raise_for_status()
            payload = resp.json()

        if payload.get("errors"):
            first_msg = payload["errors"][0].get("message", "GraphQL query error")
            return {
                "source": "gnomad",
                "dataset": GNOMAD_DATASET,
                "variant_id": variant_id,
                "found": False,
                "genome": None,
                "exome": None,
                "error": first_msg,
            }

        variant = (payload.get("data") or {}).get("variant")
        if not variant:
            return {
                "source": "gnomad",
                "dataset": GNOMAD_DATASET,
                "variant_id": variant_id,
                "found": False,
                "genome": None,
                "exome": None,
                "error": None,
            }

        def _extract_counts(block: dict[str, Any] | None) -> dict[str, Any] | None:
            if not isinstance(block, dict):
                return None
            return {
                "ac": block.get("ac"),
                "an": block.get("an"),
                "af": block.get("af"),
            }

        return {
            "source": "gnomad",
            "dataset": GNOMAD_DATASET,
            "variant_id": variant.get("variant_id") or variant_id,
            "found": True,
            "genome": _extract_counts(variant.get("genome")),
            "exome": _extract_counts(variant.get("exome")),
            "error": None,
        }
    except httpx.HTTPError as exc:
        return {
            "source": "gnomad",
            "dataset": GNOMAD_DATASET,
            "variant_id": variant_id,
            "found": False,
            "genome": None,
            "exome": None,
            "error": f"gnomAD request failed: {exc}",
        }
    except ValueError as exc:
        return {
            "source": "gnomad",
            "dataset": GNOMAD_DATASET,
            "variant_id": variant_id,
            "found": False,
            "genome": None,
            "exome": None,
            "error": f"gnomAD JSON parse failed: {exc}",
        }


def get_evidence(chrom: str, pos: int, ref: str, alt: str) -> dict[str, Any]:
    """Fetch live ClinVar and gnomAD r4 evidence for a GRCh38 variant."""
    return {
        "clinvar": clinvar(chrom, pos),
        "gnomad": gnomad(chrom, pos, ref, alt),
    }
