# Vari(AI)ntLens — Multi-Agent ACMG & Tumor Board Studio

Vari(AI)ntLens is a full-stack clinical-genomics web application for interpreting and reclassifying genomic **Variants of Uncertain Significance (VUS)** using live NCBI ClinVar, gnomAD r4, NCBI PubMed, ClinicalTrials.gov v2, AlphaGenome regulatory scoring, and Gemini multi-agent reasoning.

## Key Capabilities

- **Step 1 — VCF Upload & Assembly Selection**: Upload standard GRCh38/GRCh37 `.vcf` files or load the included `samples/demo.vcf` fixture.
- **Step 2 — Multi-Agent Pipeline Graph & Trace**: Live interactive SVG pipeline DAG connecting VCF intake, ClinVar/gnomAD lookup, AlphaGenome scoring (with in-app JSON cache upload), and Stages A–C reasoning.
- **Step 3 — Visual Evidence & Molecular Inspection**:
  - Gene-domain & exon lollipop plot synchronized with an interactive **3D Protein Structure & Mutation Viewer** (Three.js PBR).
  - **DNA-to-Protein Zoom Microscope** (codon triplet shift, amino acid chemistry delta, vertebrate conservation).
  - **Oncology Signaling & Synthetic-Lethality Pathway Map** (HRR, p53, MAPK/PI3K, MMR).
  - **Live NCBI PubMed Literature & PS3/PS4 Evidence Synthesizer** anchored to verified PMIDs.
  - Real-time ClinVar E-utilities, gnomAD r4 allele frequency charts, and AlphaGenome track charts.
- **Step 4 — Classifications & ACMG "What-If" Sandbox**:
  - **Germline (ACMG/AMP Tier 1–5)** vs. **Somatic (AMP/ASCO/CAP Tier I–IV)** Dual-Framework switcher.
  - Interactive Tavtigian Bayesian ACMG "What-If" simulator with one-click reviewer override application.
  - Human-in-the-loop ACMG code toggling, reviewer sign-off, and CSV export.
- **Step 5 — Tumor Board Studio & Presenter Mode**:
  - Stage C Markdown/Rendered Dossier with PDF/Print, CSV, and JSON export.
  - **3-Specialist Virtual Tumor Board** (Molecular Geneticist, Medical Oncologist, Genetic Counselor).
  - **Spoken WAV Audio Briefing** & interactive **Voice + Text Q&A** with the Tumor Board Chair.
  - **Family Pedigree & Cascade Risk Visualizer** (Autosomal Dominant / Recessive).
  - **Patient-Friendly Plain-Language Summary** with interactive doctor-visit checklist.
  - **Targeted Therapies & Live ClinicalTrials.gov v2 Recruiting Study Matcher**.
  - Full-screen keyboard-navigable **Tumor Board Presenter Mode**.
- **Case History & Cohort Intelligence**:
  - Firebase Authentication + Firestore case persistence and side-by-side comparison.
  - **VUS Upgrade Watchlist** ("Re-check Live") comparing saved snapshots against live ClinVar & gnomAD r4.
  - **Cohort OncoPrint Mutation Heatmap** across saved and reference cases.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Three.js, Lucide icons, Firebase Web SDK (`src/`).
- **Backend**: Express + TypeScript (`server.ts`, `server/studioRoutes.ts`) proxying all Gemini Interactions API (`@google/genai`) calls and live biomedical APIs.
- **Database & Auth**: Firebase Firestore + Google Sign-In (`firebase-blueprint.json`, `firestore.rules`).

## Local Development

1. Copy `.env.example` to `.env` and set your environment variables:
   ```bash
   cp .env.example .env
   ```
   Required server-side variable:
   - `GEMINI_API_KEY` — Gemini API key (server-side only, never exposed to the client).
   Optional:
   - `ALPHAGENOME_API_KEY` — Live AlphaGenome regulatory scoring key (in-app cache upload works without it).

2. Install dependencies and start the development server on port `3000`:
   ```bash
   npm install
   npm run dev
   ```

3. Build for production:
   ```bash
   npm run build
   npm start
   ```
