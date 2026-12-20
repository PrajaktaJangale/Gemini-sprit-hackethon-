"""FastAPI entrypoint exposing /healthz and /api/analyze via run_pipeline_in_threadpool."""

from __future__ import annotations

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse

from app.pipeline import run_pipeline_in_threadpool

app = FastAPI(title="Vari(AI)ntLens")


@app.get("/healthz")
async def healthz() -> dict[str, bool]:
    return {"ok": True}


@app.post("/api/analyze")
async def analyze(
    request: Request,
    file: UploadFile | None = File(default=None),
) -> JSONResponse:
    filename = "demo.vcf"
    vcf_text = ""

    if file is not None:
        filename = (file.filename or "uploaded.vcf")[:128]
        raw = await file.read()
        vcf_text = raw.decode("utf-8", errors="replace")
    else:
        content_type = request.headers.get("content-type", "")
        if "application/json" in content_type:
            payload = await request.json()
            if isinstance(payload, dict):
                if isinstance(payload.get("filename"), str) and payload["filename"].strip():
                    filename = payload["filename"].strip()[:128]
                vcf_text = str(
                    payload.get("content")
                    or payload.get("vcfText")
                    or payload.get("vcf")
                    or ""
                )
        else:
            raw = await request.body()
            vcf_text = raw.decode("utf-8", errors="replace")

    try:
        result = await run_pipeline_in_threadpool(vcf_text=vcf_text, filename=filename)
        return JSONResponse(content=result)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
