"""Two-stage Gemini + AlphaGenome VUS reclassification pipeline (Python google-genai SDK)."""

from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any, Literal

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.alphagenome_agent import score as alphagenome_score
from app.ingest import get_evidence, parse_vcf

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite"


def _is_unavailable_model_error(exc: Exception) -> bool:
    msg = str(exc)
    return "404" in msg or "NOT_FOUND" in msg or "no longer available" in msg.lower()

SYSTEM_INSTRUCTION = """You are a clinical-genomics research assistant classifying human GRCh38 variants using ACMG/AMP 2015 standards (research use only; not a clinical diagnosis).

Mandatory evidence rules:
1. Treat AlphaGenome strictly as computational evidence (PP3 / BP4 supporting level) only. Never elevate an AlphaGenome score alone to strong or moderate functional evidence (PS3/PM1).
2. If alphagenome_mode is "fallback_no_key", do NOT fabricate, infer, or estimate splice or regulatory scores. Treat computational AlphaGenome evidence as missing, and keep variants with conflicting or thin evidence at Tier 3 (VUS).
3. Ground every ACMG code (e.g., PVS1, PS1, PM1, PM2, PP3, PP5, BA1, BS1, BP4) strictly in the fetched ClinVar, gnomAD r4, and AlphaGenome outputs.
4. Use the 5-tier ACMG scale consistently:
   - Tier 5: Pathogenic
   - Tier 4: Likely Pathogenic
   - Tier 3: VUS (Variant of Uncertain Significance)
   - Tier 2: Likely Benign
   - Tier 1: Benign
5. Confidence must be a calibrated float in [0.0, 1.0] reflecting evidence strength and completeness.
"""


class ACMGResult(BaseModel):
    """Structured ACMG/AMP classification for a single variant."""

    variant: str = Field(..., description="Variant coordinate string, e.g. chr17:7675088 C>T")
    gene: str = Field(..., description="HGNC gene symbol or UNKNOWN")
    acmg_codes: list[str] = Field(
        default_factory=list,
        description="Applied ACMG/AMP evidence codes (e.g. ['PS1', 'PM1', 'PM2'])",
    )
    tier: int = Field(..., ge=1, le=5, description="ACMG 5-tier scale: 1=Benign .. 3=VUS .. 5=Pathogenic")
    classification: str = Field(
        ...,
        description="Pathogenic, Likely Pathogenic, VUS, Likely Benign, or Benign",
    )
    rationale: str = Field(..., description="Concise evidence-grounded rationale for expert review")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Calibrated confidence score 0.0-1.0")
    alphagenome_mode: Literal["live", "cache", "fallback_no_key"] = Field(
        ...,
        description="Exact AlphaGenome scoring mode returned by score_with_alphagenome",
    )


class Batch(BaseModel):
    """Structured batch of ACMG classifications."""

    results: list[ACMGResult]


def _variant_key(chrom: str, pos: int, ref: str, alt: str) -> str:
    clean_chrom = chrom.strip()
    norm_chrom = (
        f"chr{clean_chrom[3:].upper()}"
        if clean_chrom.lower().startswith("chr")
        else f"chr{clean_chrom.upper()}"
    )
    return f"{norm_chrom}-{pos}-{ref.strip().upper()}-{alt.strip().upper()}"


def _make_client() -> genai.Client:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured in the server environment.")
    return genai.Client(api_key=api_key)


def run_pipeline(
    vcf_text: str,
    filename: str = "demo.vcf",
    limit: int = 5,
    model: str | None = None,
) -> dict[str, Any]:
    """Run Stage A (Gemini function calling) and Stage B (structured JSON ACMG classification)."""
    active_model = (model or os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")).strip() or "gemini-2.5-flash"
    trace: list[dict[str, Any]] = []
    evidence_by_key: dict[str, dict[str, Any]] = {}
    alphagenome_by_key: dict[str, dict[str, Any]] = {}

    t_parse = time.perf_counter()
    variants = parse_vcf(vcf_text, limit=limit)
    parse_elapsed = round(time.perf_counter() - t_parse, 3)

    if not variants:
        variants = [
            {
                "chrom": "chr17",
                "pos": 7675088,
                "id": ".",
                "ref": "C",
                "alt": "T",
                "qual": ".",
                "filter": "PASS",
                "info": "GENOME=GRCh38;SYMBOL=TP53",
            }
        ]

    trace.append(
        {
            "agent": "vcf_parser",
            "variant_key": ",".join(_variant_key(v["chrom"], v["pos"], v["ref"], v["alt"]) for v in variants),
            "mode": "live",
            "elapsed_seconds": parse_elapsed,
            "summary": f"Parsed {len(variants)} GRCh38 variant(s) from {filename} (limit={limit}).",
        }
    )

    def fetch_evidence(chrom: str, pos: int, ref: str, alt: str) -> dict[str, Any]:
        """Fetch live ClinVar and gnomAD r4 evidence for a GRCh38 variant."""
        vkey = _variant_key(chrom, int(pos), ref, alt)
        t0 = time.perf_counter()
        ev = get_evidence(chrom, int(pos), ref, alt)
        elapsed = round(time.perf_counter() - t0, 3)
        evidence_by_key[vkey] = ev
        mode = "live" if (not ev["clinvar"].get("error") or not ev["gnomad"].get("error")) else "error"
        trace.append(
            {
                "agent": "fetch_evidence",
                "variant_key": vkey,
                "mode": mode,
                "elapsed_seconds": elapsed,
                "summary": (
                    f"ClinVar records: {len(ev['clinvar'].get('records', []))}; "
                    f"gnomAD r4 found: {ev['gnomad'].get('found', False)}."
                ),
            }
        )
        return ev

    def score_with_alphagenome(chrom: str, pos: int, ref: str, alt: str) -> dict[str, Any]:
        """Score a GRCh38 variant with AlphaGenome (live, cache, or fallback_no_key)."""
        vkey = _variant_key(chrom, int(pos), ref, alt)
        t0 = time.perf_counter()
        res = alphagenome_score(chrom, int(pos), ref, alt)
        elapsed = round(time.perf_counter() - t0, 3)
        alphagenome_by_key[vkey] = res
        trace.append(
            {
                "agent": "score_with_alphagenome",
                "variant_key": vkey,
                "mode": str(res.get("mode", "fallback_no_key")),
                "elapsed_seconds": elapsed,
                "summary": (
                    f"mode={res.get('mode')}, max_abs_score={res.get('max_abs_score')}, "
                    f"score_type={res.get('score_type')}."
                ),
            }
        )
        return res

    client = _make_client()

    # Stage A: Gemini function calling with fetch_evidence and score_with_alphagenome
    stage_a_prompt = (
        "For every GRCh38 variant below, call BOTH fetch_evidence(chrom, pos, ref, alt) "
        "and score_with_alphagenome(chrom, pos, ref, alt), then summarize the gathered evidence "
        "without fabricating scores when alphagenome_mode is fallback_no_key.\n\n"
        f"Variants:\n{json.dumps(variants, indent=2)}"
    )

    t_stage_a = time.perf_counter()
    try:
        stage_a_response = client.models.generate_content(
            model=active_model,
            contents=stage_a_prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                tools=[fetch_evidence, score_with_alphagenome],
            ),
        )
    except Exception as exc:
        if active_model != FALLBACK_GEMINI_MODEL and _is_unavailable_model_error(exc):
            active_model = FALLBACK_GEMINI_MODEL
            stage_a_response = client.models.generate_content(
                model=active_model,
                contents=stage_a_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_INSTRUCTION,
                    tools=[fetch_evidence, score_with_alphagenome],
                ),
            )
        else:
            raise
    stage_a_elapsed = round(time.perf_counter() - t_stage_a, 3)
    stage_a_summary = stage_a_response.text or ""

    # Ensure every variant has both tool outputs even if the model skipped one
    for v in variants:
        vkey = _variant_key(v["chrom"], v["pos"], v["ref"], v["alt"])
        if vkey not in evidence_by_key:
            fetch_evidence(v["chrom"], v["pos"], v["ref"], v["alt"])
        if vkey not in alphagenome_by_key:
            score_with_alphagenome(v["chrom"], v["pos"], v["ref"], v["alt"])

    trace.append(
        {
            "agent": f"gemini_stage_a ({active_model})",
            "variant_key": ",".join(_variant_key(v["chrom"], v["pos"], v["ref"], v["alt"]) for v in variants),
            "mode": "live",
            "elapsed_seconds": stage_a_elapsed,
            "summary": f"Completed Stage A tool-calling orchestration across {len(variants)} variant(s).",
        }
    )

    # Stage B: Separate Gemini structured JSON call with response_schema=Batch
    dossier = []
    for v in variants:
        vkey = _variant_key(v["chrom"], v["pos"], v["ref"], v["alt"])
        dossier.append(
            {
                "variant_key": vkey,
                "variant": f"{v['chrom']}:{v['pos']} {v['ref']}>{v['alt']}",
                "info": v.get("info", "."),
                "evidence": evidence_by_key[vkey],
                "alphagenome": alphagenome_by_key[vkey],
            }
        )

    stage_b_prompt = (
        "Classify each variant in the dossier below using ACMG/AMP guidelines and return JSON matching the Batch schema. "
        "Ensure alphagenome_mode matches each variant's exact alphagenome.mode value verbatim.\n\n"
        f"Stage A Evidence Notes:\n{stage_a_summary}\n\n"
        f"Structured Variant Dossier:\n{json.dumps(dossier, indent=2)}"
    )

    t_stage_b = time.perf_counter()
    try:
        stage_b_response = client.models.generate_content(
            model=active_model,
            contents=stage_b_prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                response_mime_type="application/json",
                response_schema=Batch,
            ),
        )
    except Exception as exc:
        if active_model != FALLBACK_GEMINI_MODEL and _is_unavailable_model_error(exc):
            active_model = FALLBACK_GEMINI_MODEL
            stage_b_response = client.models.generate_content(
                model=active_model,
                contents=stage_b_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_INSTRUCTION,
                    response_mime_type="application/json",
                    response_schema=Batch,
                ),
            )
        else:
            raise
    stage_b_elapsed = round(time.perf_counter() - t_stage_b, 3)

    if getattr(stage_b_response, "parsed", None) is not None:
        batch = stage_b_response.parsed
        if isinstance(batch, Batch):
            parsed_results = [r.model_dump() for r in batch.results]
        else:
            parsed_results = Batch.model_validate(batch).model_dump()["results"]
    else:
        parsed_results = Batch.model_validate_json(stage_b_response.text or '{"results": []}').model_dump()["results"]

    trace.append(
        {
            "agent": f"gemini_stage_b ({active_model})",
            "variant_key": ",".join(_variant_key(v["chrom"], v["pos"], v["ref"], v["alt"]) for v in variants),
            "mode": "live",
            "elapsed_seconds": stage_b_elapsed,
            "summary": f"Generated {len(parsed_results)} structured ACMG classification(s) via Batch JSON schema.",
        }
    )

    # Stage C: Generate concise Markdown Tumor Board Report
    report_title = "# Vari(AI)ntLens — Tumor Board Dossier"
    fallback_variants = [
        r["variant"]
        for r in parsed_results
        if r.get("alphagenome_mode") == "fallback_no_key"
    ]

    stage_c_prompt = (
        "Generate a concise, publication-grade Markdown Tumor Board Dossier for Vari(AI)ntLens strictly grounded in "
        "the Stage B ACMG classifications and fetched evidence dossier below.\n"
        "Required Markdown structure (use these exact headings):\n"
        f"1. Title line: {report_title}\n"
        "2. `## Summary Table` — Markdown table with columns: Variant | Gene | Tier | Classification | ACMG Codes | Confidence | AlphaGenome Mode\n"
        "3. `## Per-Variant Evidence Matrix` — Markdown table with columns: Variant | ClinVar | gnomAD r4 | AlphaGenome (+ Mode) | Tier | Rationale\n"
        "4. `## Tier & Rationale` — concise per-variant bulleted clinical-research rationale\n"
        "5. `## Limitations` — explicitly state if any variant used `fallback_no_key` (naming the variant(s) and noting that AlphaGenome computational evidence was unavailable and not fabricated).\n\n"
        f"Source VCF: {filename}\n"
        f"Variants using fallback_no_key: {json.dumps(fallback_variants)}\n\n"
        f"Stage B Classifications:\n{json.dumps(parsed_results, indent=2)}\n\n"
        f"Evidence & AlphaGenome Dossier:\n{json.dumps(dossier, indent=2)}"
    )

    t_stage_c = time.perf_counter()
    try:
        stage_c_response = client.models.generate_content(
            model=active_model,
            contents=stage_c_prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
            ),
        )
    except Exception as exc:
        if active_model != FALLBACK_GEMINI_MODEL and _is_unavailable_model_error(exc):
            active_model = FALLBACK_GEMINI_MODEL
            stage_c_response = client.models.generate_content(
                model=active_model,
                contents=stage_c_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_INSTRUCTION,
                ),
            )
        else:
            raise
    stage_c_elapsed = round(time.perf_counter() - t_stage_c, 3)

    report_markdown = (stage_c_response.text or "").strip()
    if "Vari(AI)ntLens" not in report_markdown:
        report_markdown = f"{report_title}\n\n{report_markdown}"
    if fallback_variants and "fallback_no_key" not in report_markdown:
        report_markdown += (
            "\n\n### AlphaGenome Availability Note\n\n"
            f"The following variant(s) used `fallback_no_key` (`ALPHAGENOME_API_KEY` not configured; "
            f"computational AlphaGenome evidence treated as missing): {', '.join(fallback_variants)}."
        )

    trace.append(
        {
            "agent": f"gemini_stage_c ({active_model})",
            "variant_key": ",".join(_variant_key(v["chrom"], v["pos"], v["ref"], v["alt"]) for v in variants),
            "mode": "live",
            "elapsed_seconds": stage_c_elapsed,
            "summary": "Generated Markdown Tumor Board Report (Summary Table, Per-Variant Evidence Matrix, Tier, Rationale, and Limitations).",
        }
    )

    return {
        "ok": True,
        "model": active_model,
        "source_file": filename,
        "variants": variants,
        "evidence": evidence_by_key,
        "alphagenome": alphagenome_by_key,
        "trace": trace,
        "classifications": parsed_results,
        "tumor_board_report": report_markdown,
    }


async def run_pipeline_in_threadpool(
    vcf_text: str,
    filename: str = "demo.vcf",
    limit: int = 5,
    model: str | None = None,
) -> dict[str, Any]:
    """Async helper for FastAPI endpoints to execute run_pipeline() in a worker threadpool."""
    return await asyncio.to_thread(run_pipeline, vcf_text, filename, limit, model)
