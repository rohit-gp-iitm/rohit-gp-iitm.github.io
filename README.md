# AI-Enabled Location-Agnostic Business Feasibility & Credit Advisory Framework

**EMBA Project — DoMS, Indian Institute of Technology Madras**
- **Student:** Rohit Gandupalli (Roll No: `MS25W052`)
- **Faculty Guide:** Dr. Arun Kumar G, DoMS, Indian Institute of Technology Madras

This project standardizes multi-location business feasibility evaluation into an interactive decision-support framework. Built upon three completed comparative restaurant/café feasibility studies, the application enables entrepreneurs, consultants, and evaluators to plug in business assumptions for any city, district, locality, or PIN code and obtain location-specific financial projections, sensitivity scenarios, a weighted feasibility score, side-by-side location comparisons, and indicative Indian MSME credit advisory.

---

## 1. Project Objectives & Faculty Feedback Addressed

The project directly translates the five stages of academic review feedback into a unified workflow:

1. **Multi-Geography & Granular Expansion:** Progressed from inter-city comparison (**Srikakulam vs. Chennai**) to partial operating-record comparison (**Koramangala 4th Block, Bengaluru vs. Anna Nagar, Chennai**) and urban vs. district-town micro-market analysis (**Anna Nagar vs. Chengalpattu**).
2. **Entrepreneur & Consulting Report Readiness:** Delivers full market positioning, competition assessment, P&L projections, break-even analysis, SWOT synthesis, risk flags, and financing pathways.
3. **Interactive Variable-Driven Modeling:** Supports both **Express Quick-Start** (partial variables auto-populated from location benchmarks) and **Detailed Financial Modeling** (including direct POS sales run-rate ingestion and live What-If sensitivity sliders).
4. **Location-Agnostic Framework:** Retains consistent financial, scoring, and regulatory rules while dynamically adapting local drivers—rent, security deposit norms, staffing wages, average ticket ceilings, delivery aggregator mix, consumer preferences, and urban/rural scheme subsidies—to the chosen locality.
5. **Grounded AI & Analytical Governance:** Keeps all financial arithmetic, debt amortization, and credit-rule matching strictly deterministic while distinguishing user quotes, official data, market benchmarks, and model estimates.

---

## 2. Consolidated Comparative Case Studies Included

All six historical evaluations from the EMBA project reports are preserved inside the tool for instant inspection, comparison, and automated back-testing:

| Case Study | Location / Micro-Market | Evidence Basis | Monthly Revenue | Annual Revenue | Annual Op. Surplus (EBITDA) | Monthly Break-Even | Project Cost | Illustrative Score |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Case 1A** | **Srikakulam Town**, AP | Illustrative regional scenario (`₹325 × 110 × 30`) | ₹10.73 L | ₹128.70 L | ₹45.96 L *(₹3.83 L/mo)* | Not separately stated | ₹30.00 L | **81 / 100** |
| **Case 1B** | **Chennai Metro**, TN | Illustrative urban scenario (`₹450 × 170 × 30`) | ₹22.95 L | ₹275.40 L | ₹100.20 L *(₹8.35 L/mo)* | Not separately stated | ₹51.00 L | **76 / 100** |
| **Case 2A** | **Koramangala 4th Block, Bengaluru** | Partial POS records (89 days: Jun–Aug 2026), salary sheet, Aug purchases | ₹13.81 L *(run-rate)* | ₹165.67 L | ₹53.81 L | ₹7.51 L | ₹45.00 L | **75 / 100** |
| **Case 2B** | **Anna Nagar, Chennai** | Illustrative demand + ₹185/sq.ft rent benchmark | ₹22.95 L | ₹275.40 L | ₹106.24 L | ₹9.64 L | ₹51.00 L | **78 / 100** |
| **Case 3A** | **Anna Nagar, Chennai** | Illustrative demand + ₹190/sq.ft rent benchmark | ₹22.95 L | ₹275.40 L | ₹105.59 L | ₹9.72 L | ₹51.00 L | **75 / 100** |
| **Case 3B** | **Chengalpattu Town** *(excl. Mahindra World City)* | Suburban district-town model (`₹300 × 120 × 30`) + ₹45/sq.ft benchmark | ₹10.80 L | ₹129.60 L | ₹40.96 L | ₹5.68 L | ₹42.00 L | **76 / 100** |

> **Reconciliation Note:** The three studies represent progressive model versions rather than one controlled dataset. Case 1 treated costs as flat monthly expenses, whereas Cases 2 and 3 separated variable food and payment/aggregator charges from fixed/semi-fixed overheads and added depreciation, 7-year reducing-balance interest, and indicative tax/PAT. The dashboard preserves each case’s original context while providing a unified v2.0 rubric for new locations.

---

## 3. Analytical Framework & Methodology

### A. Location Intelligence & Data Provenance
- **Curated & Transfer Localities:** Includes the five primary case-study micro-markets plus transfer benchmarks across metro corridors, Tier-2 cities, SEZ/industrial hubs (e.g., *Mahindra World City*), and rural highway clusters.
- **Unseen Location Support:** Any user-entered city, locality, or PIN code is mapped to a **Micro-Market Archetype** to estimate rent, deposit months, wages, ticket size, and demand/competition priors.
- **Mandatory Provenance Tagging:** Inputs and benchmarks are classified transparently as `(a)` User actual/quotation, `(b)` Official published data, `(c)` Third-party listing/benchmark, `(d)` Model-derived estimate, or `(e)` Illustrative placeholder.

### B. Financial & Viability Model
- **Revenue & Capacity Checks:** Models both `Average Bill × Daily Covers` and `Historical POS Run-Rate`, checks physical seating density (`sq. ft. per seat`) and implied daily table turns, and offers toggles for **Year-1 Demand Ramp-Up** and **India 18% Non-ITC GST Leakage** on commercial rent and aggregator fees.
- **Profitability, Break-Even & Debt Coverage:** Computes Contribution Margin, Operating Surplus (EBITDA proxy), Operating & Cash Break-Even, 7-year monthly-EMI reducing-balance loan schedules, Depreciation, PBT, Indicative PAT, Payback, and **Debt Service Coverage Ratio (DSCR)** across eight stress scenarios.

### C. Five-Factor Feasibility Scoring (`100 Points`)
Retains the project’s established factor weights:
- **Demand (30%)** — Catchment density, purchasing power, and projected revenue strength
- **Competition (25%)** — Competitive saturation and occupancy-cost resilience
- **Financial Feasibility (20%)** — Contribution margin, break-even headroom, DSCR, and combined stress survival
- **Skill Match (15%)** — Promoter operating experience and staffing plan readiness
- **Risk Profile (10%)** — Data confidence, lease burden, seating constraints, and demand concentration

The dashboard also displays a **Location-Only Normalized Score (out of 100, excluding Skill Match)** so users can isolate pure geographic attractiveness when comparing multiple sites for the same promoter.

### D. Indicative Indian MSME Credit Advisory
Screens project funding needs and borrower inputs against dated eligibility rules (clarifying matched, unmet, and pending criteria without making automated loan-sanction claims):
- **PMEGP (Ministry of MSME / KVIC):** Evaluates ₹20 L new service-sector project cost ceiling (₹25 L for existing upgradation), ≤60% working capital share, and **location-linked subsidy rates** (15% Urban / 25% Rural for General category; 25% Urban / 35% Rural for Special categories).
- **PMMY / MUDRA (CGFMU-Backed):** Screens Shishu (≤₹50,000), Kishor (₹50,001–₹5 L), Tarun (₹5–10 L), and Tarun Plus (₹10–20 L, restricted to repeat borrowers who repaid a prior Tarun loan).
- **MSME Term Loan + Working Capital (CGTMSE):** Evaluates collateral-free MSE coverage norms (margin ≥20%, indicative DSCR ≥1.25x).
- **Stand-Up India:** Screens ₹10 L–₹100 L composite loans for greenfield enterprises led by SC/ST or Woman entrepreneurs (based strictly on voluntarily supplied inputs).
- **Pre-Sanction Checklist:** Tracks promoter KYC, lease quotations, DPR, FSSAI, GST, Municipal Trade Licence, and Fire NOC readiness.

---

## 4. Project Documents & Usage

- **Source Project Documentation:**
  - `Consolidated_Comparative_Case_Studies_and_Dashboard_Development_Report.docx` — Consolidation of Cases 1–3, financial assumptions, reconciliation notes, and validation plan.
  - `AI_Location_Agnostic_Feasibility_Dashboard_System_Design_Blueprint.docx` — Functional architecture, data model, financial formulas, scoring methodology, AI guardrails, and governance checklist.
- **Using the Dashboard (`index.html`):**
  1. Open the hosted GitHub Pages URL (or `index.html` locally).
  2. Pick a one-click starter case or enter any new locality and click **Auto-Assemble from Location**.
  3. Review **Insights & Financials** (including interactive What-If sliders), **Score & Credit Advisory**, and **Compare Locations**.
  4. Save analyses to **History**, export backups or `.md`/`.csv`/PDF reports, and run **Verify Back-Tests (6)** anytime from the header to audit model calculations against the original reports.

---

## 5. Limitations & Research Integrity

- This tool is an academic decision-support prototype and **does not replace** primary field research, negotiated lease quotations, detailed project reports (DPRs), statutory clearances, or a lender’s independent credit appraisal.
- Case 1 and Anna Nagar/Chengalpattu customer volumes and ticket sizes are illustrative planning assumptions; only Case 2 Bengaluru incorporates partial POS sales, purchase, and payroll records.
- Scheme limits, subsidy percentages, and tax/GST rules are subject to official government and lender circulars; always verify current eligibility on official portals before applying.
