# AI-Enabled Location-Agnostic Business Feasibility & Credit Advisory Dashboard

A static, zero-backend client-side web application built for **GitHub Pages (`*.github.io`)** implementing the architecture, financial engine, five-factor scoring model, Indian MSME credit advisory rules, and comparative case-study benchmarks from the MBA project reports.

## Key Capabilities

- **Location-Agnostic Intelligence Engine:** Resolves any Indian city, district, locality, or PIN code using curated local benchmarks (across all 5 project study locations plus additional Metro, Tier-2, District Town, Industrial Corridor, and Rural archetypes) or a tiered fallback estimator—tagging every parameter with provenance (`(a)` User Actual to `(e)` Placeholder), observation date, and confidence level.
- **Adaptive Input Modes:**
  - **Concept & Planning Mode:** Enter full or partial inputs; auto-assemble missing local benchmarks from location intelligence.
  - **POS / Operational Run-Rate Mode:** Paste or upload daily sales/POS records, purchases, and payroll sheets (like Case 2 Bengaluru) to derive run-rate financials automatically.
- **Deterministic Financial & Cash-Flow Engine:** Computes monthly/annual revenue, variable & fixed costs, physical seating density checks, operating & cash break-even, monthly EMI reducing-balance loan schedules, depreciation, PBT, PAT, DSCR, payback, and 6-way stress scenarios.
- **Transparent 5-Factor Scoring (`30 / 25 / 20 / 15 / 10`):** Algorithmic sub-indicator scoring alongside a 85-point location-only normalized score and legacy back-test reconciliation.
- **Indian MSME Credit Advisory:** Evaluates `PMEGP` (including Urban 15%/25% vs Rural 25%/35% subsidy rules and ₹20L/₹25L service-sector caps), `PMMY / MUDRA` (Shishu, Kishor, Tarun, Tarun Plus + CGFMU), `CGTMSE`, and `Stand-Up India` with matched/unmet/missing criteria and document checklists.
- **Persistent Browser History (`localStorage`) & Side-by-Side Comparison:** Pre-loaded with the 6 historical reference cases, supports saving/cloning/filtering/deleting user analyses, comparing any two runs side-by-side, JSON backup/restore, and printable consulting reports.
- **Back-Test Verifier:** Built-in automated validation against all 3 completed comparative case studies (`Srikakulam vs Chennai`, `Bengaluru vs Anna Nagar`, `Anna Nagar vs Chengalpattu`).

## Deploy to GitHub Pages

1. Push the repository contents (keeping `index.html`, `css/`, `js/`, and `.nojekyll` in the root) to GitHub.
2. Open **Repository Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
4. Your live dashboard will publish automatically at `https://<your-username>.github.io/<repo-name>/` with zero build step or backend server required.
