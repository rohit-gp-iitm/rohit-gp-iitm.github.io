/**
 * Main Dashboard UI Controller
 * Accessible tabs, validation, reactive calculation, SVG charts, comparison,
 * history management, POS parser, back-test verification, and report exports.
 */
(function (global) {
  'use strict';

  const {
    BUSINESS_TEMPLATES,
    CURATED_LOCATIONS,
    REFERENCE_CASES
  } = global.FeasibCatalog;

  const {
    LocationEngine,
    FinancialEngine,
    ScoringEngine,
    CreditEngine,
    InsightsEngine,
    POSParser,
    BacktestRunner,
    round2
  } = global.FeasibEngines;

  const Charts = global.FeasibCharts;
  const Storage = global.FeasibStorage;
  const XlsxExport = global.FeasibXlsx;

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  // Safe DOM creation helpers (no untrusted innerHTML interpolation)
  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined) continue;
      if (k === 'className') node.className = v;
      else if (k === 'textContent') node.textContent = v;
      else if (k.startsWith('dataset.')) node.dataset[k.slice(8)] = String(v);
      else node.setAttribute(k, String(v));
    }
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child === null || child === undefined) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function fmtL(val) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return 'N/A';
    return `₹${Number(val).toFixed(2)} L`;
  }

  function fmtINR(val) {
    return `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;
  }

  // Application State
  const state = {
    history: [],
    currentInputs: null,
    currentResult: null,
    compareIdA: null,
    compareIdB: null,
    checklistDone: new Set()
  };

  // DOM References
  const form = document.getElementById('feasibility-form');
  const announcer = document.getElementById('live-announcer');
  const sortStatus = document.getElementById('table-sort-status');
  const toastRegion = document.getElementById('toast-region');
  const toastMessage = document.getElementById('toast-message');
  const btnDismissToast = document.getElementById('btn-dismiss-toast');
  let announceTimer = null;
  let toastTimer = null;
  let priorToastFocus = null;

  function hideToast(returnFocus = false) {
    if (!toastRegion) return;
    toastRegion.hidden = true;
    clearTimeout(toastTimer);
    if (returnFocus && priorToastFocus && typeof priorToastFocus.focus === 'function') {
      priorToastFocus.focus();
    }
    priorToastFocus = null;
  }

  function announce(msg, showToast = true) {
    if (announcer) {
      clearTimeout(announceTimer);
      announcer.textContent = '';
      announceTimer = setTimeout(() => {
        announcer.textContent = msg;
      }, 60);
    }
    // Suppress visible toast while a modal dialog is open so it isn't hidden under inert backdrop
    if (showToast && toastRegion && toastMessage && !document.querySelector('dialog[open]')) {
      toastMessage.textContent = msg;
      toastRegion.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (!toastRegion.matches(':focus-within') && !toastRegion.matches(':hover')) {
          hideToast(false);
        }
      }, 4200);
    }
  }

  if (btnDismissToast) {
    btnDismissToast.addEventListener('focus', () => {
      if (!priorToastFocus && document.activeElement !== btnDismissToast) {
        priorToastFocus = document.activeElement;
      }
      clearTimeout(toastTimer);
    });
    btnDismissToast.addEventListener('click', () => hideToast(true));
  }
  if (toastRegion) {
    toastRegion.addEventListener('mouseenter', () => clearTimeout(toastTimer));
    toastRegion.addEventListener('mouseleave', () => {
      if (!toastRegion.hidden) {
        toastTimer = setTimeout(() => hideToast(false), 2600);
      }
    });
  }

  // ---------- 1. Tabs Management (Accessible Roving Tabindex + Arrow Keys) ----------
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const panels = [...document.querySelectorAll('[role="tabpanel"]')];

  function activateTab(tab) {
    const targetPanelId = tab.dataset.panel;
    for (const t of tabs) {
      const selected = t === tab;
      t.setAttribute('aria-selected', selected ? 'true' : 'false');
      t.setAttribute('tabindex', selected ? '0' : '-1');
    }
    for (const p of panels) {
      const active = p.id === targetPanelId;
      p.hidden = !active;
      if (active) p.setAttribute('tabindex', '0');
      else p.removeAttribute('tabindex');
    }
    tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (e) => {
      let nextIdx = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx !== null) {
        e.preventDefault();
        tabs[nextIdx].focus();
        activateTab(tabs[nextIdx]);
      }
    });
  });

  // ---------- 2. Accessible Validation Sync (:user-invalid + Fallback) ----------
  function initFormValidation() {
    const supportsUserInvalid = CSS.supports('selector(:user-invalid)');
    const dirtyState = new WeakMap();

    const linkError = (input, shown) => {
      const errorId = input.dataset.error;
      if (!errorId) return;
      const ids = (input.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
      else input.removeAttribute('aria-describedby');
    };

    const syncField = (elNode, announceErr = false) => {
      if (!elNode.matches?.('input, select, textarea')) return;
      const isInvalid = supportsUserInvalid
        ? elNode.matches(':user-invalid')
        : Boolean(dirtyState.get(elNode)?.hasBlurred && !elNode.validity.valid);

      if (!supportsUserInvalid) {
        elNode.classList.toggle('user-invalid-fallback', isInvalid);
      }
      elNode.setAttribute('aria-invalid', isInvalid ? 'true' : 'false');
      linkError(elNode, isInvalid);
      if (isInvalid && announceErr && elNode.dataset.error) {
        const errNode = document.getElementById(elNode.dataset.error);
        if (errNode) announce(errNode.textContent.trim());
      }
    };

    form.querySelectorAll('input, select, textarea').forEach((n) => n.setAttribute('aria-invalid', 'false'));

    form.addEventListener('blur', (e) => {
      const st = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
      st.hasBlurred = true;
      dirtyState.set(e.target, st);
      syncField(e.target, true);
    }, true);

    form.addEventListener('input', (e) => {
      const st = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      dirtyState.set(e.target, st);
      if (e.target.hasAttribute('aria-invalid')) syncField(e.target, false);
    });

    form.addEventListener('invalid', (e) => {
      const st = dirtyState.get(e.target) || { hasInteracted: true, hasBlurred: true };
      st.hasInteracted = true;
      st.hasBlurred = true;
      dirtyState.set(e.target, st);
      syncField(e.target, false);
    }, true);
  }

  // ---------- 3. Form Serialization & Hydration ----------
  function populateLocationSelect() {
    const locSelect = document.getElementById('locationId');
    for (const loc of CURATED_LOCATIONS) {
      locSelect.appendChild(el('option', { value: loc.id, textContent: loc.displayName }));
    }
  }

  function readInputsFromForm() {
    const fd = new FormData(form);
    const num = (k, def = 0) => {
      const v = fd.get(k);
      if (v === null || v === '') return def;
      const n = Number(v);
      return Number.isFinite(n) ? n : def;
    };

    const existingLegacy = state.currentInputs?.legacyScores || null;
    const existingDepOverride = state.currentInputs?.depreciableOverrideLakhs || 0;

    return {
      projectName: String(fd.get('projectName') || '').trim() || 'Untitled Feasibility Run',
      businessType: String(fd.get('businessType') || 'restaurant_casual'),
      locationId: String(fd.get('locationId') || 'custom'),
      customLocation: String(fd.get('customLocation') || '').trim(),
      city: String(fd.get('city') || '').trim(),
      state: String(fd.get('state') || '').trim(),
      pin: String(fd.get('pin') || '').trim(),
      archetype: String(fd.get('archetype') || 'auto'),
      areaClassification: String(fd.get('areaClassification') || 'urban'),
      shopAreaSqft: num('shopAreaSqft', 1000),
      seatingCapacity: num('seatingCapacity', 0),
      revenueMode: String(fd.get('revenueMode') || 'ticket_covers'),
      avgBill: num('avgBill', 0),
      customersPerDay: num('customersPerDay', 0),
      operatingDaysMonth: num('operatingDaysMonth', 30),
      annualOperatingDays: num('annualOperatingDays', 360),
      posTotalSales: num('posTotalSales', 0),
      posDays: num('posDays', 30),
      foodCostPct: num('foodCostPct', 30),
      aggregatorPct: num('aggregatorPct', 3.4),
      applyGstLeakage: document.getElementById('applyGstLeakage').checked,
      applyRampUp: document.getElementById('applyRampUp').checked,
      rentMonthly: num('rentMonthly', 0),
      camMonthly: num('camMonthly', 0),
      payrollMonthly: num('payrollMonthly', 0),
      electricityMonthly: num('electricityMonthly', 0),
      waterMonthly: num('waterMonthly', 0),
      internetMonthly: num('internetMonthly', 0),
      licencesAccPosInsMonthly: num('licencesAccPosInsMonthly', 0),
      repairsMonthly: num('repairsMonthly', 0),
      marketingMonthly: num('marketingMonthly', 0),
      otherAdminMonthly: num('otherAdminMonthly', 0),
      capexLakhs: num('capexLakhs', 0),
      depositLakhs: num('depositLakhs', 0),
      preOpLakhs: num('preOpLakhs', 0),
      workingCapLakhs: num('workingCapLakhs', 0),
      depreciableOverrideLakhs: existingDepOverride,
      promoterPct: num('promoterPct', 30),
      interestRate: num('interestRate', 11.5),
      loanTenureYears: num('loanTenureYears', 7),
      depreciationRate: state.currentInputs?.depreciationRate || 10,
      taxRate: num('taxRate', 25),
      businessStage: String(fd.get('businessStage') || 'greenfield'),
      entityType: String(fd.get('entityType') || 'proprietorship'),
      specialCategory: String(fd.get('specialCategory') || 'general'),
      promoterExperienceYears: num('promoterExperienceYears', 3),
      scoringMode: String(fd.get('scoringMode') || 'algorithmic_v2'),
      priorTarunRepaid: document.getElementById('priorTarunRepaid').checked,
      legacyScores: existingLegacy
    };
  }

  function writeInputsToForm(inputs) {
    const setVal = (id, val) => {
      const node = document.getElementById(id);
      if (node) node.value = val ?? '';
    };

    setVal('projectName', inputs.projectName);
    setVal('businessType', inputs.businessType || 'restaurant_casual');
    setVal('locationId', inputs.locationId || 'custom');
    setVal('customLocation', inputs.customLocation || '');
    setVal('city', inputs.city || '');
    setVal('state', inputs.state || '');
    setVal('pin', inputs.pin || '');
    setVal('archetype', inputs.archetype || 'auto');
    setVal('areaClassification', inputs.areaClassification || 'urban');
    setVal('shopAreaSqft', inputs.shopAreaSqft ?? 1000);
    setVal('seatingCapacity', inputs.seatingCapacity ?? 55);

    const isPos = inputs.revenueMode === 'pos_run_rate';
    document.getElementById('revModeTicket').checked = !isPos;
    document.getElementById('revModePos').checked = isPos;
    toggleRevenueModeUI(isPos);

    setVal('avgBill', inputs.avgBill ?? 0);
    setVal('customersPerDay', inputs.customersPerDay ?? 0);
    setVal('operatingDaysMonth', inputs.operatingDaysMonth ?? 30);
    setVal('annualOperatingDays', inputs.annualOperatingDays ?? 360);
    setVal('posTotalSales', inputs.posTotalSales ?? 0);
    setVal('posDays', inputs.posDays ?? 30);
    setVal('foodCostPct', inputs.foodCostPct ?? 30);
    setVal('aggregatorPct', inputs.aggregatorPct ?? 3.4);
    document.getElementById('applyGstLeakage').checked = Boolean(inputs.applyGstLeakage);
    document.getElementById('applyRampUp').checked = Boolean(inputs.applyRampUp);

    setVal('rentMonthly', inputs.rentMonthly ?? 0);
    setVal('camMonthly', inputs.camMonthly ?? 0);
    setVal('payrollMonthly', inputs.payrollMonthly ?? 0);
    setVal('electricityMonthly', inputs.electricityMonthly ?? 0);
    setVal('waterMonthly', inputs.waterMonthly ?? 0);
    setVal('internetMonthly', inputs.internetMonthly ?? 0);
    setVal('licencesAccPosInsMonthly', inputs.licencesAccPosInsMonthly ?? 0);
    setVal('repairsMonthly', inputs.repairsMonthly ?? 0);
    setVal('marketingMonthly', inputs.marketingMonthly ?? 0);
    setVal('otherAdminMonthly', inputs.otherAdminMonthly ?? 0);

    setVal('capexLakhs', inputs.capexLakhs ?? 0);
    setVal('depositLakhs', inputs.depositLakhs ?? 0);
    setVal('preOpLakhs', inputs.preOpLakhs ?? 0);
    setVal('workingCapLakhs', inputs.workingCapLakhs ?? 0);
    setVal('promoterPct', inputs.promoterPct ?? 30);
    setVal('interestRate', inputs.interestRate ?? 11.5);
    setVal('loanTenureYears', inputs.loanTenureYears ?? 7);
    setVal('taxRate', inputs.taxRate ?? 25);

    setVal('businessStage', inputs.businessStage || 'greenfield');
    setVal('entityType', inputs.entityType || 'proprietorship');
    setVal('specialCategory', inputs.specialCategory || 'general');
    setVal('promoterExperienceYears', inputs.promoterExperienceYears ?? 3);
    setVal('scoringMode', inputs.scoringMode || 'algorithmic_v2');
    document.getElementById('priorTarunRepaid').checked = Boolean(inputs.priorTarunRepaid);

    state.currentInputs = { ...inputs };
  }

  function toggleRevenueModeUI(isPos) {
    document.getElementById('ticket-mode-fields').hidden = isPos;
    document.getElementById('pos-mode-fields').hidden = !isPos;
  }

  // ---------- 4. Live Engine Evaluation & Rendering ----------
  function evaluateAndRender() {
    const inputs = readInputsFromForm();
    state.currentInputs = inputs;

    const locationProfile = LocationEngine.resolve(inputs);
    const financials = FinancialEngine.calculate(inputs);
    const scoring = ScoringEngine.evaluate(inputs, locationProfile, financials);
    const credit = CreditEngine.evaluate(inputs, locationProfile, financials);
    const insights = InsightsEngine.generate(inputs, locationProfile, financials, scoring, credit);

    state.currentResult = {
      id: 'live-current',
      title: inputs.projectName,
      inputs,
      locationProfile,
      financials,
      scoring,
      credit,
      insights
    };

    renderLocationPreview(locationProfile);
    updateRupeeEquivalents(inputs);
    syncSandboxSliders(inputs, financials);
    renderBanner(state.currentResult);
    updatePrintHeader(state.currentResult);
    renderInsightsTab(state.currentResult);
    renderCreditTab(state.currentResult);
    refreshCompareSelectors();
    renderComparison();
  }

  function updatePrintHeader(res) {
    const titleEl = document.getElementById('print-report-title');
    const metaEl = document.getElementById('print-report-meta');
    if (titleEl) titleEl.textContent = res.title;
    if (metaEl) {
      metaEl.textContent = `Location: ${res.locationProfile.displayName} (${res.locationProfile.archetypeLabel}) · Provenance: ${res.locationProfile.provenance.sourceLabel} · Score: ${res.scoring.active.total}/100 · Generated: ${new Date().toLocaleDateString('en-IN')}`;
    }
  }

  function updateRupeeEquivalents(inputs) {
    const map = {
      'equiv-rentMonthly': inputs.rentMonthly,
      'equiv-payrollMonthly': inputs.payrollMonthly,
      'equiv-capexLakhs': inputs.capexLakhs,
      'equiv-workingCapLakhs': inputs.workingCapLakhs
    };
    for (const [id, lakhVal] of Object.entries(map)) {
      const node = document.getElementById(id);
      if (node) {
        const rupees = Math.round((Number(lakhVal) || 0) * 100000);
        node.textContent = `= ₹${rupees.toLocaleString('en-IN')}`;
      }
    }
  }

  function syncSandboxSliders(inputs, fin) {
    const simCust = document.getElementById('sim-customers');
    const simBill = document.getElementById('sim-bill');
    const simRent = document.getElementById('sim-rent');
    const simFood = document.getElementById('sim-food');
    if (!simCust || !simBill || !simRent || !simFood) return;

    const isPos = inputs.revenueMode === 'pos_run_rate';
    simCust.disabled = isPos;
    simBill.disabled = isPos;

    if (!isPos) {
      simCust.max = String(Math.max(400, Math.ceil((Number(inputs.customersPerDay) || 170) * 1.5)));
      simBill.max = String(Math.max(1200, Math.ceil((Number(inputs.avgBill) || 450) * 1.5)));
      simCust.value = clampRange(inputs.customersPerDay, 30, Number(simCust.max));
      simBill.value = clampRange(inputs.avgBill, 100, Number(simBill.max));
      document.getElementById('sim-customers-val').textContent = String(inputs.customersPerDay);
      document.getElementById('sim-bill-val').textContent = `₹${inputs.avgBill}`;
    } else {
      document.getElementById('sim-customers-val').textContent = 'POS Mode';
      document.getElementById('sim-bill-val').textContent = `${fmtINR(fin.dailyRevenueINR)}/d`;
    }

    simRent.max = String(Math.max(5, Math.ceil((Number(inputs.rentMonthly) || 2) * 1.5)));
    simRent.value = clampRange(inputs.rentMonthly, 0.15, Number(simRent.max));
    simFood.value = clampRange(inputs.foodCostPct, 18, 70);
    document.getElementById('sim-rent-val').textContent = fmtL(inputs.rentMonthly);
    document.getElementById('sim-food-val').textContent = `${Number(inputs.foodCostPct).toFixed(1)}%`;
  }

  function clampRange(val, min, max) {
    const n = Number(val) || min;
    return Math.max(min, Math.min(max, n));
  }

  function renderLocationPreview(profile) {
    document.getElementById('loc-preview-summary').textContent =
      `${profile.displayName} — Archetype: ${profile.archetypeLabel} (${profile.areaClassification.toUpperCase()}). Rent benchmark: ${profile.rentRange} · Typical deposit: ${profile.depositMonths} months · ${profile.competitorDensityLabel}.`;
    document.getElementById('loc-preview-provenance').textContent =
      `Provenance: ${profile.provenance.sourceLabel} · Date: ${profile.provenance.sourceDate} · Confidence: ${profile.provenance.confidence}`;
  }

  function renderBanner(res) {
    document.getElementById('banner-mode-badge').textContent =
      res.inputs.scoringMode === 'legacy_backtest' ? 'Back-Test Mode' : 'Live Model';
    document.getElementById('banner-project-name').textContent = res.title;
    document.getElementById('banner-location-label').textContent = res.locationProfile.displayName;
    document.getElementById('banner-provenance-label').textContent =
      `${res.locationProfile.archetypeLabel} · ${res.locationProfile.provenance.sourceType.toUpperCase()}`;
    document.getElementById('banner-rev').textContent = `${fmtL(res.financials.monthlyRevenue)}/mo`;
    document.getElementById('banner-surplus').textContent = `${fmtL(res.financials.operatingSurplusAnnual)}/yr`;
    document.getElementById('banner-be').textContent =
      res.financials.monthlyBreakEven !== null ? `${fmtL(res.financials.monthlyBreakEven)}/mo` : 'N/A';
    document.getElementById('banner-score').textContent = `${res.scoring.active.total}/100`;
  }

  function renderInsightsTab(res) {
    const { financials: fin, locationProfile: prof, insights } = res;

    document.getElementById('insights-verdict').textContent = insights.verdict;

    const alertHost = document.getElementById('insights-alerts');
    alertHost.replaceChildren();
    for (const a of insights.alerts) {
      alertHost.appendChild(el('div', {
        className: `alert-item ${a.severity === 'warning' ? 'alert-warning' : 'alert-info'}`
      }, [
        el('strong', { textContent: `${a.title}: ` }),
        a.detail
      ]));
    }

    // KPI Cards
    const kpiHost = document.getElementById('kpi-grid');
    kpiHost.replaceChildren();
    const kpis = [
      { label: 'Annual Revenue', val: fmtL(fin.annualRevenue), sub: `${fmtL(fin.monthlyRevenue)}/month (${fmtINR(fin.dailyRevenueINR)}/day)`, tone: '' },
      { label: 'Operating Surplus (EBITDA)', val: fmtL(fin.operatingSurplusAnnual), sub: `${fin.ebitdaMarginPct}% margin · ${fmtL(fin.operatingSurplusMonthly)}/mo`, tone: fin.operatingSurplusAnnual > 0 ? 'kpi-positive' : 'kpi-caution' },
      { label: 'Operating Break-Even', val: fin.monthlyBreakEven !== null ? `${fmtL(fin.monthlyBreakEven)}/mo` : 'N/A', sub: `${fin.breakEvenPctOfSales ?? 'N/A'}% of sales · Headroom ${fmtL(fin.monthlyHeadroom)}`, tone: (fin.breakEvenPctOfSales ?? 100) <= 65 ? 'kpi-positive' : 'kpi-caution' },
      { label: 'Cash Break-Even (Incl. EMI+Tax)', val: fin.monthlyCashBreakEven !== null ? `${fmtL(fin.monthlyCashBreakEven)}/mo` : 'N/A', sub: `EMI ${fmtL(fin.loanSchedule.monthlyEMI)}/mo`, tone: '' },
      { label: 'Indicative Year-1 PAT', val: fmtL(fin.pat), sub: `PBT ${fmtL(fin.pbt)} − Tax ${fmtL(fin.taxProvision)}`, tone: fin.pat > 0 ? 'kpi-positive' : 'kpi-caution' },
      { label: 'Debt Coverage (DSCR)', val: fin.dscr !== null ? `${fin.dscr}x` : 'Self-Funded', sub: fin.simplePaybackMonths ? `Simple payback ~${fin.simplePaybackMonths} mos` : 'Payback N/A', tone: fin.dscr === null || fin.dscr >= 1.5 ? 'kpi-positive' : 'kpi-caution' }
    ];
    for (const k of kpis) {
      kpiHost.appendChild(el('div', { className: `kpi-card ${k.tone}`.trim() }, [
        el('p', { className: 'kpi-label', textContent: k.label }),
        el('p', { className: 'kpi-val', textContent: k.val }),
        el('p', { className: 'kpi-sub', textContent: k.sub })
      ]));
    }

    // Charts
    Charts.renderCostCompositionChart(document.getElementById('chart-composition'), fin);
    Charts.renderBreakEvenChart(document.getElementById('chart-breakeven'), fin);
    Charts.renderScenarioChart(document.getElementById('chart-scenarios'), fin);

    // P&L Table
    const pnlBody = document.getElementById('tbody-pnl');
    pnlBody.replaceChildren();
    const pnlRows = [
      ['Projected Sales / Revenue', fmtL(fin.monthlyRevenue), fmtL(fin.annualRevenue), true],
      [`Food / Raw Material (${fin.foodCostPct}%)`, fmtL(fin.annualFoodCost / 12), fmtL(fin.annualFoodCost)],
      [`Card / Aggregator Charges (${fin.aggregatorPct}%)`, fmtL(fin.annualAggCost / 12), fmtL(fin.annualAggCost)],
      [`Contribution Margin (${fin.contributionMarginPct}%)`, fmtL(fin.annualContribution / 12), fmtL(fin.annualContribution), true],
      ['Rent (Base)', fmtL(fin.fixedBreakdownMo.rent), fmtL(fin.fixedBreakdownMo.rent * 12)],
      ...(fin.fixedBreakdownMo.nonItcRentGst > 0 ? [['Non-ITC 18% GST on Rent', fmtL(fin.fixedBreakdownMo.nonItcRentGst), fmtL(fin.fixedBreakdownMo.nonItcRentGst * 12)]] : []),
      ['CAM / Building Maintenance', fmtL(fin.fixedBreakdownMo.cam), fmtL(fin.fixedBreakdownMo.cam * 12)],
      ['Staff Payroll', fmtL(fin.fixedBreakdownMo.payroll), fmtL(fin.fixedBreakdownMo.payroll * 12)],
      ['Utilities (Electricity, Water, Internet)', fmtL(fin.fixedBreakdownMo.electricity + fin.fixedBreakdownMo.water + fin.fixedBreakdownMo.internet), fmtL((fin.fixedBreakdownMo.electricity + fin.fixedBreakdownMo.water + fin.fixedBreakdownMo.internet) * 12)],
      ['Licences, Accounting, POS & Insurance', fmtL(fin.fixedBreakdownMo.licencesAccPosIns), fmtL(fin.fixedBreakdownMo.licencesAccPosIns * 12)],
      ['Repairs, Marketing & Other Admin', fmtL(fin.fixedBreakdownMo.repairs + fin.fixedBreakdownMo.marketing + fin.fixedBreakdownMo.otherAdmin), fmtL((fin.fixedBreakdownMo.repairs + fin.fixedBreakdownMo.marketing + fin.fixedBreakdownMo.otherAdmin) * 12)],
      ['Total Fixed / Semi-Fixed Costs', fmtL(fin.monthlyFixedCost), fmtL(fin.annualFixedCost), true],
      ['Operating Surplus (EBITDA Proxy)', fmtL(fin.operatingSurplusMonthly), fmtL(fin.operatingSurplusAnnual), true],
      ['Depreciation (Straight-Line)', fmtL(fin.annualDepreciation / 12), fmtL(fin.annualDepreciation)],
      ['Year-1 Term Loan Interest', fmtL(fin.year1Interest / 12), fmtL(fin.year1Interest)],
      ['Profit Before Tax (PBT)', fmtL(fin.pbt / 12), fmtL(fin.pbt)],
      [`Tax Provision (${fin.taxRate}%)`, fmtL(fin.taxProvision / 12), fmtL(fin.taxProvision)],
      ['Indicative Profit After Tax (PAT)', fmtL(fin.pat / 12), fmtL(fin.pat), true]
    ];
    for (const [label, mo, yr, highlight] of pnlRows) {
      pnlBody.appendChild(el('tr', { className: highlight ? 'row-highlight' : '' }, [
        el('th', { scope: 'row', textContent: label }),
        el('td', { className: 'num', textContent: mo }),
        el('td', { className: 'num', textContent: yr })
      ]));
    }

    // Capex & Ratios Table
    const capBody = document.getElementById('tbody-capex');
    capBody.replaceChildren();
    const capRows = [
      ['Fit-out & Equipment Capex', fmtL(fin.capex), `Depreciable base: ${fmtL(fin.depreciableBase)} @ ${res.inputs.depreciationRate}% SL`],
      ['Lease Security Deposit', fmtL(fin.deposit), `Non-depreciable (~${prof.depositMonths} mos local norm)`],
      ['Pre-Operative & Licences', fmtL(fin.preOp), 'Registrations, pre-opening promo'],
      ['Initial Working Capital', fmtL(fin.workingCap), `${fin.totalProjectCost > 0 ? ((fin.workingCap / fin.totalProjectCost) * 100).toFixed(1) : 0}% of total project cost`],
      ['TOTAL PROJECT COST', fmtL(fin.totalProjectCost), `Promoter ${fmtL(fin.promoterAmount)} (${fin.promoterPct}%) · Debt ${fmtL(fin.debtAmount)}`, true],
      ['Occupancy (Rent + CAM) / Revenue', `${fin.rentToRevenuePct}%`, 'Healthy target typically ≤ 10%'],
      ['Payroll / Revenue', `${fin.payrollToRevenuePct}%`, 'Staffing efficiency benchmark'],
      ['Space Density', fin.sqftPerSeat !== null ? `${fin.sqftPerSeat} sq.ft/seat` : 'Delivery / Retail', `${res.inputs.shopAreaSqft} sq.ft · ${res.inputs.seatingCapacity} seats`],
      ['Implied Daily Seat Turns', fin.tableTurnsPerDay !== null ? `${fin.tableTurnsPerDay}x / day` : 'POS / Non-Dine-in', 'Covers ÷ seating capacity'],
      ['Pre-Tax ROCE (Year-1 EBIT / Cost)', `${fin.rocePct}%`, 'Unadjusted Year-1 illustration']
    ];
    for (const [label, val, note, highlight] of capRows) {
      capBody.appendChild(el('tr', { className: highlight ? 'row-highlight' : '' }, [
        el('th', { scope: 'row', textContent: label }),
        el('td', { className: 'num', textContent: val }),
        el('td', { textContent: note })
      ]));
    }

    // Scenarios Table
    const scenBody = document.getElementById('tbody-scenarios');
    scenBody.replaceChildren();
    for (const s of fin.scenarios) {
      scenBody.appendChild(el('tr', { className: s.label === 'Base Case' ? 'row-highlight' : '' }, [
        el('th', { scope: 'row', 'dataset.value': s.label, textContent: s.label }),
        el('td', { className: 'num', 'dataset.label': 'Op. Surplus (₹L)', 'dataset.value': s.operatingSurplusAnnual, textContent: fmtL(s.operatingSurplusAnnual) }),
        el('td', { className: 'num', 'dataset.label': 'PAT (₹L)', 'dataset.value': s.pat, textContent: fmtL(s.pat) }),
        el('td', { className: 'num', 'dataset.label': 'BE/Mo (₹L)', 'dataset.value': s.monthlyBreakEven ?? 9999, textContent: fmtL(s.monthlyBreakEven) }),
        el('td', { className: 'num', 'dataset.label': 'DSCR', 'dataset.value': s.dscr ?? 999, textContent: s.dscr !== null ? `${s.dscr}x` : 'N/A' })
      ]));
    }

    // Loan Amortization Schedule
    const loanBody = document.getElementById('tbody-loan');
    loanBody.replaceChildren();
    for (const yr of fin.loanSchedule.yearly) {
      loanBody.appendChild(el('tr', {}, [
        el('th', { scope: 'row', textContent: `Year ${yr.year}` }),
        el('td', { className: 'num', 'dataset.label': 'Opening Balance', textContent: fmtL(yr.opening) }),
        el('td', { className: 'num', 'dataset.label': 'Annual Interest', textContent: fmtL(yr.interest) }),
        el('td', { className: 'num', 'dataset.label': 'Principal Repaid', textContent: fmtL(yr.principal) }),
        el('td', { className: 'num', 'dataset.label': 'Total Debt Service', textContent: fmtL(yr.emiTotal) }),
        el('td', { className: 'num', 'dataset.label': 'Closing Balance', textContent: fmtL(yr.closing) })
      ]));
    }

    // Location Intel & SWOT
    const dlLoc = document.getElementById('dl-location-intel');
    dlLoc.replaceChildren();
    const locItems = [
      ['Micro-Market Archetype', `${prof.archetypeLabel} (${prof.areaClassification})`],
      ['Catchment Summary', prof.catchmentSummary],
      ['Purchasing Power', prof.purchasingPower],
      ['Competitive Landscape', `${prof.competitorDensityLabel}. Examples: ${prof.competitorExamples.join(', ')}`],
      ['Consumer Hypothesis', prof.consumerHypothesis],
      ['Suggested Hours', prof.operatingHours],
      ['Data Provenance', `${prof.provenance.sourceLabel} (${prof.provenance.sourceDate}; Confidence: ${prof.provenance.confidence})`]
    ];
    for (const [dt, dd] of locItems) {
      dlLoc.appendChild(el('dt', { textContent: dt }));
      dlLoc.appendChild(el('dd', { textContent: dd }));
    }

    const leverList = document.getElementById('list-levers');
    leverList.replaceChildren();
    const levers = insights.levers.length ? insights.levers : ['Current parameters sit within balanced baseline operating thresholds. Validate local rent quotes and footfall counts before commitment.'];
    for (const lv of levers) {
      leverList.appendChild(el('li', { textContent: lv }));
    }

    const swotHost = document.getElementById('swot-grid');
    swotHost.replaceChildren();
    const quadrants = [
      ['Strengths', insights.swot.strengths],
      ['Weaknesses / Risks', insights.swot.weaknesses],
      ['Opportunities', insights.swot.opportunities],
      ['Threats', insights.swot.threats]
    ];
    for (const [heading, items] of quadrants) {
      const ul = el('ul', {}, (items.length ? items : ['None flagged under current inputs.']).map((i) => el('li', { textContent: i })));
      swotHost.appendChild(el('div', { className: 'swot-box' }, [
        el('h4', { textContent: heading }),
        ul
      ]));
    }
  }

  function renderCreditTab(res) {
    const { scoring, credit } = res;
    document.getElementById('score-total-val').textContent = scoring.active.total;
    document.getElementById('score-band-label').textContent = scoring.band;
    document.getElementById('score-loc-only').textContent = `${scoring.locationOnlyNormalized} / 100`;
    document.getElementById('score-algo-val').textContent = `${scoring.algorithmic.total} / 100`;
    document.getElementById('score-mode-label').textContent = scoring.mode;
    Charts.renderFactorBars(document.getElementById('score-bars-host'), scoring);

    const scoreBody = document.getElementById('tbody-scoring');
    scoreBody.replaceChildren();
    for (const sub of scoring.subIndicators) {
      scoreBody.appendChild(el('tr', {}, [
        el('th', { scope: 'row', textContent: sub.factor }),
        el('td', { className: 'num', textContent: `${sub.score} / ${sub.max}` }),
        el('td', { textContent: sub.rationale })
      ]));
    }

    const dlFund = document.getElementById('dl-funding-summary');
    dlFund.replaceChildren();
    const s = credit.recommendedStructure;
    const fundRows = [
      ['Eligible Project Cost', fmtL(s.projectCost)],
      ['Promoter Contribution', `${fmtL(s.promoterContribution)} (${res.financials.promoterPct}%)`],
      ['Total Proposed Debt', fmtL(s.totalDebt)],
      ['Indicative Term Loan', fmtL(s.termLoanComponent)],
      ['Indicative Working Capital (CC/OD)', fmtL(s.workingCapitalLimit)],
      ['Monthly EMI (Year-1–N)', `${fmtL(res.financials.loanSchedule.monthlyEMI)} / month`],
      ['Year-1 Indicative DSCR', res.financials.dscr !== null ? `${res.financials.dscr}x` : 'Self-Funded']
    ];
    for (const [k, v] of fundRows) {
      dlFund.appendChild(el('dt', { textContent: k }));
      dlFund.appendChild(el('dd', { textContent: v }));
    }

    const clHost = document.getElementById('list-credit-checklist');
    clHost.replaceChildren();
    credit.checklist.forEach((c, idx) => {
      const cbId = `doc-check-${idx}`;
      const cb = el('input', { type: 'checkbox', id: cbId });
      cb.checked = state.checklistDone.has(c.item);
      cb.addEventListener('change', () => {
        if (cb.checked) state.checklistDone.add(c.item);
        else state.checklistDone.delete(c.item);
      });
      clHost.appendChild(el('li', {}, [
        cb,
        el('label', { for: cbId, textContent: c.item }),
        el('span', { className: 'badge badge-neutral', textContent: c.category })
      ]));
    });

    document.getElementById('credit-rules-note').textContent = credit.effectiveNote;
    document.getElementById('credit-rules-version').textContent = `Rules v${credit.rulesVersion}`;

    const pGrid = document.getElementById('credit-pathways-grid');
    pGrid.replaceChildren();
    for (const p of credit.pathways) {
      const badgeClass = p.status.includes('Recommended') || p.status.includes('Potentially Eligible')
        ? 'badge-success'
        : p.status.includes('Ineligible') || p.status.includes('Outside')
          ? 'badge-danger'
          : 'badge-warning';

      const card = el('div', { className: 'pathway-card' }, [
        el('div', { className: 'pathway-header' }, [
          el('h4', { textContent: p.name }),
          el('span', { className: `badge ${badgeClass}`, textContent: p.status })
        ])
      ]);

      if (p.matched.length) {
        card.appendChild(el('strong', { className: 'mini-label', textContent: 'Matched Criteria' }));
        card.appendChild(el('ul', { className: 'pathway-list' }, p.matched.map((m) => el('li', { textContent: `✓ ${m}` }))));
      }
      if (p.unmet.length) {
        card.appendChild(el('strong', { className: 'mini-label', textContent: 'Unmet / Limiting Criteria' }));
        card.appendChild(el('ul', { className: 'pathway-list' }, p.unmet.map((u) => el('li', { textContent: `✕ ${u}` }))));
      }
      if (p.missing.length) {
        card.appendChild(el('strong', { className: 'mini-label', textContent: 'Pending Verification' }));
        card.appendChild(el('ul', { className: 'pathway-list' }, p.missing.map((m) => el('li', { textContent: `? ${m}` }))));
      }
      card.appendChild(el('p', { className: 'pathway-note', textContent: `${p.note} (Rule date: ${p.effectiveDate})` }));
      pGrid.appendChild(card);
    }
  }

  // ---------- 5. Comparison Tab ----------
  function getComparableRuns() {
    const runs = [...state.history];
    if (state.currentResult) {
      runs.unshift({
        ...state.currentResult,
        id: 'live-current',
        title: `[Current Editor] ${state.currentResult.title}`
      });
    }
    return runs;
  }

  function refreshCompareSelectors() {
    const runs = getComparableRuns();
    const selA = document.getElementById('compare-select-a');
    const selB = document.getElementById('compare-select-b');
    const prevA = state.compareIdA || 'live-current';
    const prevB = state.compareIdB || (runs.find((r) => r.id === 'ref-c3-chengalpattu')?.id || runs[1]?.id || runs[0]?.id);

    selA.replaceChildren();
    selB.replaceChildren();
    for (const r of runs) {
      selA.appendChild(el('option', { value: r.id, textContent: r.title }));
      selB.appendChild(el('option', { value: r.id, textContent: r.title }));
    }

    selA.value = runs.some((r) => r.id === prevA) ? prevA : runs[0]?.id;
    selB.value = runs.some((r) => r.id === prevB) ? prevB : (runs[1]?.id || runs[0]?.id);
    state.compareIdA = selA.value;
    state.compareIdB = selB.value;
  }

  function renderComparison() {
    const runs = getComparableRuns();
    const runA = runs.find((r) => r.id === state.compareIdA) || runs[0];
    const runB = runs.find((r) => r.id === state.compareIdB) || runs[1] || runs[0];
    if (!runA || !runB) return;

    document.getElementById('cmp-col-a').textContent = runA.title.slice(0, 28);
    document.getElementById('cmp-col-b').textContent = runB.title.slice(0, 28);

    Charts.renderComparisonChart(document.getElementById('chart-compare'), runA, runB);

    const fA = runA.financials;
    const fB = runB.financials;
    const sA = runA.scoring;
    const sB = runB.scoring;

    const commentary = document.getElementById('compare-commentary');
    commentary.replaceChildren();
    const revWinner = fA.annualRevenue >= fB.annualRevenue ? runA.title : runB.title;
    const scoreWinner = sA.active.total === sB.active.total
      ? 'Tie'
      : sA.active.total > sB.active.total ? runA.title : runB.title;
    const capRatioA = fA.totalProjectCost > 0 ? round2(fA.operatingSurplusAnnual / fA.totalProjectCost) : 0;
    const capRatioB = fB.totalProjectCost > 0 ? round2(fB.operatingSurplusAnnual / fB.totalProjectCost) : 0;

    commentary.appendChild(el('p', {}, [
      el('strong', { textContent: 'Scale vs. Capital Efficiency: ' }),
      `${revWinner} generates higher top-line revenue (₹${Math.max(fA.annualRevenue, fB.annualRevenue)} L/yr vs ₹${Math.min(fA.annualRevenue, fB.annualRevenue)} L/yr). Operating surplus-to-project-cost multiple is ${capRatioA}x for ${runA.locationProfile.city} vs ${capRatioB}x for ${runB.locationProfile.city}.`
    ]));
    commentary.appendChild(el('p', {}, [
      el('strong', { textContent: 'Weighted Score Result: ' }),
      scoreWinner === 'Tie'
        ? `Both options tie at ${sA.active.total}/100.`
        : `${scoreWinner} scores higher (${Math.max(sA.active.total, sB.active.total)}/100 vs ${Math.min(sA.active.total, sB.active.total)}/100; Location-Only normalized: ${sA.locationOnlyNormalized} vs ${sB.locationOnlyNormalized}).`
    ]));
    commentary.appendChild(el('p', {}, [
      el('strong', { textContent: 'Evidence Provenance Note: ' }),
      `A: ${runA.locationProfile.provenance.sourceLabel} | B: ${runB.locationProfile.provenance.sourceLabel}.`
    ]));

    const tbody = document.getElementById('tbody-compare');
    tbody.replaceChildren();
    const rows = [
      ['Location Archetype', runA.locationProfile.archetypeLabel, runB.locationProfile.archetypeLabel, '—'],
      ['Monthly Revenue (₹ L)', fmtL(fA.monthlyRevenue), fmtL(fB.monthlyRevenue), round2(fA.monthlyRevenue - fB.monthlyRevenue), '₹ L'],
      ['Annual Revenue (₹ L)', fmtL(fA.annualRevenue), fmtL(fB.annualRevenue), round2(fA.annualRevenue - fB.annualRevenue), '₹ L'],
      ['Monthly Rent + CAM (₹ L)', fmtL(fA.fixedBreakdownMo.rent + fA.fixedBreakdownMo.cam), fmtL(fB.fixedBreakdownMo.rent + fB.fixedBreakdownMo.cam), round2((fA.fixedBreakdownMo.rent + fA.fixedBreakdownMo.cam) - (fB.fixedBreakdownMo.rent + fB.fixedBreakdownMo.cam)), '₹ L'],
      ['Contribution Margin (%)', `${fA.contributionMarginPct}%`, `${fB.contributionMarginPct}%`, round2(fA.contributionMarginPct - fB.contributionMarginPct), 'pp'],
      ['Monthly Fixed Cost Base (₹ L)', fmtL(fA.monthlyFixedCost), fmtL(fB.monthlyFixedCost), round2(fA.monthlyFixedCost - fB.monthlyFixedCost), '₹ L'],
      ['Annual Operating Surplus (₹ L)', fmtL(fA.operatingSurplusAnnual), fmtL(fB.operatingSurplusAnnual), round2(fA.operatingSurplusAnnual - fB.operatingSurplusAnnual), '₹ L'],
      ['Monthly Break-Even Sales (₹ L)', fmtL(fA.monthlyBreakEven), fmtL(fB.monthlyBreakEven), (fA.monthlyBreakEven !== null && fB.monthlyBreakEven !== null) ? round2(fA.monthlyBreakEven - fB.monthlyBreakEven) : '—', '₹ L'],
      ['Total Project Cost (₹ L)', fmtL(fA.totalProjectCost), fmtL(fB.totalProjectCost), round2(fA.totalProjectCost - fB.totalProjectCost), '₹ L'],
      ['Indicative Year-1 PAT (₹ L)', fmtL(fA.pat), fmtL(fB.pat), round2(fA.pat - fB.pat), '₹ L'],
      ['Year-1 DSCR', fA.dscr !== null ? `${fA.dscr}x` : 'N/A', fB.dscr !== null ? `${fB.dscr}x` : 'N/A', (fA.dscr !== null && fB.dscr !== null) ? round2(fA.dscr - fB.dscr) : '—', 'x'],
      ['Weighted Score (/100)', `${sA.active.total}/100`, `${sB.active.total}/100`, sA.active.total - sB.active.total, 'pts']
    ];

    for (const [metric, vA, vB, diff, unit] of rows) {
      let diffText = String(diff);
      let diffClass = 'num';
      if (typeof diff === 'number') {
        diffText = `${diff > 0 ? '+' : ''}${diff} ${unit || ''}`.trim();
        diffClass += diff > 0 ? ' delta-pos' : diff < 0 ? ' delta-neg' : '';
      }
      tbody.appendChild(el('tr', {}, [
        el('th', { scope: 'row', textContent: metric }),
        el('td', { className: 'num', 'dataset.label': `A: ${runA.locationProfile.city}`, textContent: vA }),
        el('td', { className: 'num', 'dataset.label': `B: ${runB.locationProfile.city}`, textContent: vB }),
        el('td', { className: diffClass, 'dataset.label': 'Difference (A − B)', textContent: diffText })
      ]));
    }
  }

  // ---------- 6. History Management ----------
  function renderHistoryTable() {
    const query = (document.getElementById('history-search').value || '').toLowerCase().trim();
    const filterType = document.getElementById('history-filter-type').value;

    const filtered = state.history.filter((r) => {
      if (filterType === 'user' && r.isReference) return false;
      if (filterType === 'reference' && !r.isReference) return false;
      if (!query) return true;
      return `${r.title} ${r.locationProfile.displayName} ${r.inputs.businessType} ${r.caseGroup}`.toLowerCase().includes(query);
    });

    document.getElementById('history-count-badge').textContent = state.history.length;

    const tbody = document.getElementById('tbody-history');
    tbody.replaceChildren();

    if (filtered.length === 0) {
      tbody.appendChild(el('tr', {}, [
        el('td', { colspan: '8', textContent: 'No saved runs match your filter. Analyze a project and click "Analyze & Save to History" to record runs here.' })
      ]));
      return;
    }

    for (const run of filtered) {
      const dateStr = new Date(run.createdAt).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: '2-digit' });
      const badge = run.isReference
        ? el('span', { className: 'badge badge-neutral', textContent: 'Ref Case' })
        : el('span', { className: 'badge badge-success', textContent: 'Saved' });

      const btnLoad = el('button', { type: 'button', className: 'btn btn-secondary btn-sm', textContent: 'Load' });
      btnLoad.addEventListener('click', () => {
        writeInputsToForm(run.inputs);
        evaluateAndRender();
        activateTab(document.getElementById('tab-insights'));
        announce(`Loaded "${run.title}" into dashboard.`);
      });

      const btnSetA = el('button', { type: 'button', className: 'btn btn-secondary btn-sm', textContent: 'Cmp A' });
      btnSetA.addEventListener('click', () => {
        state.compareIdA = run.id;
        refreshCompareSelectors();
        renderComparison();
        activateTab(document.getElementById('tab-compare'));
      });

      const btnSetB = el('button', { type: 'button', className: 'btn btn-secondary btn-sm', textContent: 'Cmp B' });
      btnSetB.addEventListener('click', () => {
        state.compareIdB = run.id;
        refreshCompareSelectors();
        renderComparison();
        activateTab(document.getElementById('tab-compare'));
      });

      const btnDelete = el('button', {
        type: 'button',
        className: 'btn btn-danger-outline btn-sm',
        textContent: 'Delete',
        'aria-label': `Delete ${run.title}`
      });
      btnDelete.addEventListener('click', () => {
        state.history = Storage.deleteRun(run.id);
        renderHistoryTable();
        refreshCompareSelectors();
        announce(`Deleted "${run.title}" from history.`);
      });

      tbody.appendChild(el('tr', {}, [
        el('th', { scope: 'row', 'dataset.value': run.title }, [
          badge,
          ' ',
          run.title
        ]),
        el('td', { 'dataset.label': 'Saved Date', 'dataset.value': run.createdAt, textContent: dateStr }),
        el('td', { 'dataset.label': 'Location', 'dataset.value': run.locationProfile.displayName, textContent: run.locationProfile.displayName }),
        el('td', { className: 'num', 'dataset.label': 'Rev/Mo', 'dataset.value': run.financials.monthlyRevenue, textContent: fmtL(run.financials.monthlyRevenue) }),
        el('td', { className: 'num', 'dataset.label': 'Surplus/Yr', 'dataset.value': run.financials.operatingSurplusAnnual, textContent: fmtL(run.financials.operatingSurplusAnnual) }),
        el('td', { className: 'num', 'dataset.label': 'Project Cost', 'dataset.value': run.financials.totalProjectCost, textContent: fmtL(run.financials.totalProjectCost) }),
        el('td', { className: 'num', 'dataset.label': 'Score', 'dataset.value': run.scoring.active.total, textContent: `${run.scoring.active.total}/100` }),
        el('td', { className: 'actions-cell', 'dataset.label': 'Actions' }, [el('div', { className: 'row-actions' }, [btnLoad, btnSetA, btnSetB, btnDelete])])
      ]));
    }
  }

  // ---------- 7. Sortable Tables (moveBefore with fallback) ----------
  function makeTableSortable(tableId) {
    const table = document.getElementById(tableId);
    if (!table) return;
    const tbody = table.tBodies[0];
    const buttons = table.tHead.querySelectorAll('button.sort-btn');

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const th = btn.closest('th');
        const dir = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
        for (const h of table.tHead.rows[0].cells) h.removeAttribute('aria-sort');
        th.setAttribute('aria-sort', dir);

        const colIdx = th.cellIndex;
        const type = th.dataset.type || 'text';
        const factor = dir === 'ascending' ? 1 : -1;
        const rows = [...tbody.rows];
        const getVal = (row) => row.cells[colIdx]?.dataset.value ?? row.cells[colIdx]?.textContent.trim() ?? '';

        rows.sort((a, b) => {
          const va = getVal(a);
          const vb = getVal(b);
          return type === 'number'
            ? factor * (Number(va) - Number(vb))
            : factor * collator.compare(va, vb);
        });

        for (const row of rows) {
          if (typeof tbody.moveBefore === 'function') tbody.moveBefore(row, null);
          else tbody.appendChild(row);
        }

        sortStatus.textContent = `Sorted by ${btn.textContent.trim()}, ${dir}, ${rows.length} rows`;
      });
    });
  }

  // ---------- 8. Native Dialog Helpers & Light-Dismiss Fallback ----------
  function setupDialog(dialogId, openBtnId, closeBtnId, onOpen) {
    const dialog = document.getElementById(dialogId);
    const openBtn = document.getElementById(openBtnId);
    const closeBtn = document.getElementById(closeBtnId);
    if (!dialog) return;

    if (openBtn) {
      openBtn.addEventListener('click', () => {
        if (onOpen) onOpen();
        dialog.showModal();
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => dialog.close());
    }
    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
      dialog.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e)) dialog.close(); });
    }
  }

  function renderBacktestResults() {
    const results = BacktestRunner.runAll();
    const host = document.getElementById('backtest-results-host');
    host.replaceChildren();

    for (const r of results) {
      const box = el('div', { className: 'backtest-case' }, [
        el('div', { className: 'backtest-case-head' }, [
          el('strong', { textContent: `${r.caseGroup} — ${r.title}` }),
          el('span', {
            className: `badge ${r.allPassed ? 'badge-success' : 'badge-warning'}`,
            textContent: r.allPassed ? 'ALL CHECKS PASS' : 'ROUNDING NOTE'
          })
        ])
      ]);

      const tbody = el('tbody');
      for (const c of r.checks) {
        tbody.appendChild(el('tr', {}, [
          el('th', { scope: 'row', textContent: c.metric }),
          el('td', { className: 'num', textContent: String(c.expected) }),
          el('td', { className: 'num', textContent: String(c.actual) }),
          el('td', { className: 'num', textContent: `${c.delta > 0 ? '+' : ''}${c.delta}` }),
          el('td', {}, [
            el('span', { className: `badge ${c.pass ? 'badge-success' : 'badge-warning'}`, textContent: c.pass ? 'PASS' : 'DIFF' }),
            c.note ? ` ${c.note}` : ''
          ])
        ]));
      }

      const tbl = el('table', {}, [
        el('thead', {}, [
          el('tr', {}, [
            el('th', { scope: 'col', textContent: 'Metric' }),
            el('th', { scope: 'col', className: 'num', textContent: 'Report Expected' }),
            el('th', { scope: 'col', className: 'num', textContent: 'Engine Computed' }),
            el('th', { scope: 'col', className: 'num', textContent: 'Delta' }),
            el('th', { scope: 'col', textContent: 'Status' })
          ])
        ]),
        tbody
      ]);
      box.appendChild(el('div', { className: 'table-wrapper' }, [tbl]));
      host.appendChild(box);
    }
  }

  // ---------- 9. Exports (Markdown, CSV, JSON, Print) ----------
  function downloadTextFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportMarkdownReport() {
    const res = state.currentResult;
    if (!res) return;
    const { financials: fin, locationProfile: prof, scoring, credit, insights } = res;
    const lines = [
      `# Feasibility & Credit Advisory Report: ${res.title}`,
      `- **Generated:** ${new Date().toISOString()}`,
      `- **Location:** ${prof.displayName} (${prof.archetypeLabel}; ${prof.areaClassification})`,
      `- **Provenance:** ${prof.provenance.sourceLabel} (${prof.provenance.sourceDate}; Confidence: ${prof.provenance.confidence})`,
      '',
      '## Executive Verdict',
      insights.verdict,
      '',
      '## Key Financial Outputs (₹ Lakh)',
      `- Monthly Revenue: ₹${fin.monthlyRevenue} L | Annual Revenue: ₹${fin.annualRevenue} L`,
      `- Contribution Margin: ${fin.contributionMarginPct}%`,
      `- Monthly Fixed Cost Base: ₹${fin.monthlyFixedCost} L | Annual Fixed Cost: ₹${fin.annualFixedCost} L`,
      `- Annual Operating Surplus (EBITDA Proxy): ₹${fin.operatingSurplusAnnual} L (${fin.ebitdaMarginPct}%)`,
      `- Monthly Operating Break-Even: ₹${fin.monthlyBreakEven ?? 'N/A'} L (${fin.breakEvenPctOfSales ?? 'N/A'}% of sales)`,
      `- Total Project Cost: ₹${fin.totalProjectCost} L (Promoter ₹${fin.promoterAmount} L / Debt ₹${fin.debtAmount} L)`,
      `- Year-1 Indicative PAT: ₹${fin.pat} L | Year-1 DSCR: ${fin.dscr ?? 'N/A'}x`,
      '',
      `## Five-Factor Feasibility Score: ${scoring.active.total}/100 (${scoring.mode})`,
      ...scoring.subIndicators.map((s) => `- ${s.factor}: ${s.score}/${s.max} — ${s.rationale}`),
      '',
      '## Credit Advisory Pathways',
      ...credit.pathways.map((p) => `- **${p.name}** [${p.status}]: ${p.note}`),
      '',
      '## Limitations & Governance',
      '- Preliminary decision-support projection only; does not replace property quotations, field verification, statutory DPR, or bank credit sanction.'
    ];
    const slug = res.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'feasibility-report';
    downloadTextFile(`${slug}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
    announce('Downloaded Markdown feasibility report.');
  }

  function exportFinancialCSV() {
    const res = state.currentResult;
    if (!res) return;
    const f = res.financials;
    const csvRows = [
      ['Metric', 'Monthly (INR Lakh)', 'Annual (INR Lakh)'],
      ['Revenue', f.monthlyRevenue, f.annualRevenue],
      ['Food / Raw Materials', round2(f.annualFoodCost / 12), f.annualFoodCost],
      ['Card / Aggregator Fees', round2(f.annualAggCost / 12), f.annualAggCost],
      ['Contribution', round2(f.annualContribution / 12), f.annualContribution],
      ['Fixed Operating Costs', f.monthlyFixedCost, f.annualFixedCost],
      ['Operating Surplus (EBITDA)', f.operatingSurplusMonthly, f.operatingSurplusAnnual],
      ['Depreciation', round2(f.annualDepreciation / 12), f.annualDepreciation],
      ['Year-1 Interest', round2(f.year1Interest / 12), f.year1Interest],
      ['Profit Before Tax', round2(f.pbt / 12), f.pbt],
      ['Tax Provision', round2(f.taxProvision / 12), f.taxProvision],
      ['Indicative PAT', round2(f.pat / 12), f.pat],
      ['Monthly Operating Break-Even', f.monthlyBreakEven ?? '', ''],
      ['Total Project Cost', '', f.totalProjectCost],
      ['Year-1 DSCR', '', f.dscr ?? '']
    ];
    const csv = csvRows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadTextFile('feasibility-financials.csv', csv, 'text/csv;charset=utf-8');
    announce('Downloaded financial assumptions CSV.');
  }

  function exportExcelWorkbook() {
    const res = state.currentResult;
    if (!res || !XlsxExport) return;
    const bytes = XlsxExport.exportFeasibilityWorkbook(res, state.history);
    const slug = res.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'feasibility-report';
    downloadTextFile(
      `${slug}.xlsx`,
      bytes,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    announce(`Downloaded 7-sheet Excel workbook (${slug}.xlsx).`);
  }

  function exportPdfReport() {
    if (state.currentResult) updatePrintHeader(state.currentResult);
    announce('Opening Print view — choose "Save as PDF" as the destination.');
    setTimeout(() => window.print(), 120);
  }

  function applyPresetValue(val) {
    if (!val) return;
    document.querySelectorAll('[data-quick-preset]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.quickPreset === val);
    });
    if (val.startsWith('loc:')) {
      const locId = val.slice(4);
      const { inputs, profile } = LocationEngine.buildInputsFromLocation({
        businessType: 'restaurant_casual',
        locationId: locId,
        shopAreaSqft: 1000
      }, true);
      writeInputsToForm(inputs);
      evaluateAndRender();
      announce(`Loaded transfer benchmark for ${profile.displayName}.`);
    } else {
      const ref = REFERENCE_CASES.find((r) => r.id === val);
      if (ref) {
        writeInputsToForm(ref.inputs);
        evaluateAndRender();
        announce(`Loaded reference case "${ref.title}".`);
      }
    }
  }

  function initThemeSwitcher() {
    const THEME_KEY = 'feasib_theme_v1';
    const order = ['auto', 'light', 'dark'];
    const labels = { auto: 'Theme: Auto', light: 'Theme: Light', dark: 'Theme: Dark' };
    const buttons = [
      document.getElementById('btn-theme-toggle'),
      document.getElementById('btn-theme-toggle-landing')
    ].filter(Boolean);
    let current = 'auto';
    try {
      const saved = global.localStorage.getItem(THEME_KEY);
      if (order.includes(saved)) current = saved;
    } catch { /* ignore */ }

    const applyTheme = (mode) => {
      current = mode;
      if (mode === 'auto') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', mode);
      buttons.forEach((b) => { b.textContent = labels[mode]; });
      try { global.localStorage.setItem(THEME_KEY, mode); } catch { /* ignore */ }
    };
    applyTheme(current);
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = order[(order.indexOf(current) + 1) % order.length];
        applyTheme(next);
        announce(`Switched ${labels[next]}.`, false);
      });
    });
  }

  function enterWorkspace(targetTabId = 'tab-inputs') {
    const landing = document.getElementById('landing-screen');
    const shell = document.getElementById('workspace-shell');
    if (landing) landing.hidden = true;
    if (shell) shell.hidden = false;
    const tab = document.getElementById(targetTabId);
    if (tab) activateTab(tab);
    const main = document.getElementById('main-content');
    if (main) main.focus({ preventScroll: false });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function returnToLanding() {
    const landing = document.getElementById('landing-screen');
    const shell = document.getElementById('workspace-shell');
    if (shell) shell.hidden = true;
    if (landing) landing.hidden = false;
    const title = document.getElementById('landing-title');
    if (title) {
      title.setAttribute('tabindex', '-1');
      title.focus();
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function initTabScrollHints() {
    const scroller = document.querySelector('.tablist-scroller');
    if (!scroller || CSS.supports('animation-timeline', 'scroll()')) return;
    if (typeof IntersectionObserver !== 'function') return;
    const first = scroller.firstElementChild;
    const last = scroller.lastElementChild;
    if (!first || !last) return;
    const observer = new IntersectionObserver((entries) => {
      for (const { target, intersectionRatio } of entries) {
        scroller.classList.toggle(target === first ? 'more-start' : 'more-end', intersectionRatio < 1);
      }
    }, { root: scroller, threshold: 1, rootMargin: '1px' });
    observer.observe(first);
    observer.observe(last);
  }

  // ---------- 10. Event Wiring ----------
  function wireEvents() {
    initThemeSwitcher();
    initTabScrollHints();
    initFormValidation();
    populateLocationSelect();

    // Load initial preset (Case 3 Anna Nagar) and hydrate history
    state.history = Storage.getAll();
    const initialRef = REFERENCE_CASES.find((r) => r.id === 'ref-c3-annanagar') || REFERENCE_CASES[0];
    writeInputsToForm(initialRef.inputs);
    state.compareIdA = 'ref-c3-annanagar';
    state.compareIdB = 'ref-c3-chengalpattu';
    evaluateAndRender();
    renderHistoryTable();

    // Landing screen & Overview navigation
    document.getElementById('btn-start-app').addEventListener('click', () => enterWorkspace('tab-inputs'));
    document.getElementById('btn-start-compare').addEventListener('click', () => enterWorkspace('tab-compare'));
    document.getElementById('btn-back-landing').addEventListener('click', returnToLanding);
    document.getElementById('btn-landing-backtest').addEventListener('click', () => {
      renderBacktestResults();
      document.getElementById('dialog-backtest').showModal();
    });

    // Express vs Detailed Density Toggle
    const densityBtn = document.getElementById('btn-density-toggle');
    densityBtn.addEventListener('click', () => {
      const isExpress = form.dataset.density === 'express';
      form.dataset.density = isExpress ? 'detailed' : 'express';
      densityBtn.setAttribute('aria-pressed', isExpress ? 'false' : 'true');
      densityBtn.textContent = isExpress
        ? 'Mode: Detailed (Switch to Express)'
        : 'Mode: Express (Show All Fields)';
    });

    // Starter chips + Auto-loading preset select
    document.querySelectorAll('[data-quick-preset]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const val = chip.dataset.quickPreset;
        document.getElementById('preset-selector').value = val;
        applyPresetValue(val);
      });
    });
    document.getElementById('preset-selector').addEventListener('change', (e) => {
      if (e.target.value) applyPresetValue(e.target.value);
    });

    // Interactive Tab 2 What-If Sliders synced bidirectionally
    const bindSandboxSlider = (sliderId, targetInputId) => {
      const slider = document.getElementById(sliderId);
      if (!slider) return;
      slider.addEventListener('input', () => {
        const target = document.getElementById(targetInputId);
        if (target) target.value = slider.value;
        evaluateAndRender();
      });
    };
    bindSandboxSlider('sim-customers', 'customersPerDay');
    bindSandboxSlider('sim-bill', 'avgBill');
    bindSandboxSlider('sim-rent', 'rentMonthly');
    bindSandboxSlider('sim-food', 'foodCostPct');

    document.getElementById('btn-save-sandbox').addEventListener('click', () => {
      const inputs = readInputsFromForm();
      const { record, all } = Storage.saveRun(inputs, `${inputs.projectName} (What-If)`);
      state.history = all;
      state.compareIdA = record.id;
      renderHistoryTable();
      refreshCompareSelectors();
      renderComparison();
      announce(`Saved What-If scenario "${record.title}" to history.`);
    });

    // Next/Prev step navigation shortcuts
    document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = document.getElementById(btn.dataset.jumpTab);
        if (targetTab) {
          activateTab(targetTab);
          const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
        }
      });
    });

    // Revenue mode radio switch
    document.getElementById('revModeTicket').addEventListener('change', () => {
      toggleRevenueModeUI(false);
      evaluateAndRender();
    });
    document.getElementById('revModePos').addEventListener('change', () => {
      toggleRevenueModeUI(true);
      evaluateAndRender();
    });

    // Location dropdown change -> immediately apply location benchmarks for location-agnostic behavior
    document.getElementById('locationId').addEventListener('change', (e) => {
      const val = e.target.value;
      if (val && val !== 'custom') {
        const current = readInputsFromForm();
        const tplName = (BUSINESS_TEMPLATES[current.businessType]?.name || 'Business').split('/')[0].trim();
        const locName = CURATED_LOCATIONS.find((l) => l.id === val)?.displayName || val;
        const { inputs } = LocationEngine.buildInputsFromLocation({
          ...current,
          locationId: val,
          projectName: `${tplName} — ${locName}`,
          customLocation: '',
          city: '',
          state: '',
          pin: '',
          areaClassification: ''
        }, true);
        writeInputsToForm(inputs);
        evaluateAndRender();
        announce(`Applied benchmarks for ${locName}.`);
      } else {
        evaluateAndRender();
      }
    });

    // Auto-Assemble Missing Drivers from custom typed location / partial inputs
    document.getElementById('btn-auto-assemble').addEventListener('click', () => {
      const current = readInputsFromForm();
      const tplName = (BUSINESS_TEMPLATES[current.businessType]?.name || 'Business').split('/')[0].trim();
      const { inputs, profile } = LocationEngine.buildInputsFromLocation({
        ...current,
        projectName: current.customLocation
          ? `${tplName} — ${current.customLocation}`
          : current.projectName
      }, true);
      writeInputsToForm(inputs);
      evaluateAndRender();
      announce(`Auto-assembled full model from ${profile.archetypeLabel} benchmarks for ${profile.displayName}.`);
    });

    // Preset loader button (also auto-loads on select change above)
    document.getElementById('btn-load-preset').addEventListener('click', () => {
      applyPresetValue(document.getElementById('preset-selector').value);
    });

    // Live reactive updates on any form edit
    form.addEventListener('input', (e) => {
      if (e.target.name === 'locationId' || e.target.name === 'revenueMode') return;
      evaluateAndRender();
    });
    form.addEventListener('change', (e) => {
      if (e.target.name === 'locationId' || e.target.name === 'revenueMode') return;
      evaluateAndRender();
    });

    // Save Run (Form submit or Top Save button)
    const handleSaveRun = () => {
      if (!form.checkValidity()) {
        form.reportValidity();
        const firstInvalid = form.querySelector(':invalid');
        if (firstInvalid) firstInvalid.focus();
        return;
      }
      const inputs = readInputsFromForm();
      const { record, all } = Storage.saveRun(inputs, inputs.projectName);
      state.history = all;
      state.compareIdA = record.id;
      renderHistoryTable();
      refreshCompareSelectors();
      renderComparison();
      announce(`Saved "${record.title}" to browser history.`);
      activateTab(document.getElementById('tab-insights'));
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      handleSaveRun();
    });
    document.getElementById('btn-save-history-top').addEventListener('click', handleSaveRun);

    document.getElementById('btn-jump-insights').addEventListener('click', () => {
      evaluateAndRender();
      activateTab(document.getElementById('tab-insights'));
    });

    document.getElementById('btn-reset-defaults').addEventListener('click', () => {
      const { inputs } = LocationEngine.buildInputsFromLocation({
        businessType: 'restaurant_casual',
        locationId: 'custom',
        customLocation: 'New Custom Locality',
        archetype: 'tier2_commercial',
        areaClassification: 'urban',
        shopAreaSqft: 1000
      }, true);
      writeInputsToForm(inputs);
      evaluateAndRender();
      announce('Reset model to Tier-2 default template.');
    });

    // Print / PDF / Multi-sheet Excel / Markdown / CSV / Prompt Copy
    document.getElementById('btn-print-report').addEventListener('click', exportPdfReport);
    document.getElementById('btn-export-pdf-end').addEventListener('click', exportPdfReport);
    document.getElementById('btn-export-xlsx-verdict').addEventListener('click', exportExcelWorkbook);
    document.getElementById('btn-export-xlsx-end').addEventListener('click', exportExcelWorkbook);
    document.getElementById('btn-export-markdown').addEventListener('click', exportMarkdownReport);
    document.getElementById('btn-export-csv').addEventListener('click', exportFinancialCSV);
    document.getElementById('btn-copy-ai-prompt').addEventListener('click', async () => {
      if (!state.currentResult) return;
      try {
        await navigator.clipboard.writeText(state.currentResult.insights.groundedPrompt);
        announce('Copied grounded JSON + AI prompt to clipboard.');
      } catch {
        downloadTextFile('grounded-ai-prompt.txt', state.currentResult.insights.groundedPrompt, 'text/plain;charset=utf-8');
        announce('Downloaded grounded AI prompt text file.');
      }
    });

    // Comparison selectors & quick case pairs
    document.getElementById('compare-select-a').addEventListener('change', (e) => {
      state.compareIdA = e.target.value;
      renderComparison();
    });
    document.getElementById('compare-select-b').addEventListener('change', (e) => {
      state.compareIdB = e.target.value;
      renderComparison();
    });
    document.querySelectorAll('[data-pair]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [a, b] = btn.dataset.pair.split(',');
        state.history = Storage.restoreReferenceCases();
        state.compareIdA = a;
        state.compareIdB = b;
        refreshCompareSelectors();
        renderComparison();
        renderHistoryTable();
      });
    });

    // History filtering & JSON import/export
    document.getElementById('history-search').addEventListener('input', renderHistoryTable);
    document.getElementById('history-filter-type').addEventListener('change', renderHistoryTable);
    document.getElementById('history-filter-form').addEventListener('submit', (e) => e.preventDefault());

    document.getElementById('btn-export-json').addEventListener('click', () => {
      downloadTextFile(`feasibility-history-${new Date().toISOString().slice(0, 10)}.json`, Storage.exportJSON(), 'application/json');
      announce('Exported history backup JSON.');
    });

    document.getElementById('input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const { importedCount, all } = Storage.importJSON(text);
        state.history = all;
        renderHistoryTable();
        refreshCompareSelectors();
        announce(`Imported ${importedCount} saved runs into history.`);
      } catch (err) {
        announce(`Import failed: ${err.message}`);
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('btn-restore-refs').addEventListener('click', () => {
      state.history = Storage.restoreReferenceCases();
      renderHistoryTable();
      refreshCompareSelectors();
      announce('Restored all 6 reference case studies into history.');
    });

    document.getElementById('btn-clear-user-history').addEventListener('click', () => {
      state.history = Storage.clearUserRuns();
      renderHistoryTable();
      refreshCompareSelectors();
      announce('Cleared user-saved runs (reference cases kept).');
    });

    // Sortable Tables
    makeTableSortable('table-scenarios');
    makeTableSortable('table-history');

    // Modals: Back-test & POS Parser
    setupDialog('dialog-backtest', 'btn-open-backtest', 'btn-close-backtest', renderBacktestResults);
    setupDialog('dialog-pos', 'btn-open-pos-parser', 'btn-close-pos', null);

    const posTextarea = document.getElementById('pos-raw-textarea');
    const posPreview = document.getElementById('pos-parse-preview');
    const updatePosPreview = () => {
      const parsed = POSParser.parse(posTextarea.value);
      posPreview.textContent = parsed.totalDays > 0
        ? `Parsed ${parsed.rowCount} rows · Total ${parsed.totalDays} days · Total Sales ${fmtINR(parsed.totalSales)} · Weighted Avg/Day ${fmtINR(parsed.weightedDailyAvg)} · Annualized (365d) ₹${round2((parsed.weightedDailyAvg * 365) / 1e5)} L`
        : 'Paste comma- or tab-separated rows to preview run-rate.';
      return parsed;
    };

    posTextarea.addEventListener('input', updatePosPreview);
    document.getElementById('btn-load-blr-sample').addEventListener('click', () => {
      posTextarea.value = 'June 2026, 30, 1632214\nJuly 2026, 31, 1183285.50\nAugust 1-28 2026, 28, 1224098';
      updatePosPreview();
    });
    document.getElementById('btn-apply-pos').addEventListener('click', () => {
      const parsed = updatePosPreview();
      if (parsed.totalDays <= 0 || parsed.totalSales <= 0) {
        announce('No valid POS sales rows found.');
        return;
      }
      document.getElementById('revModePos').checked = true;
      toggleRevenueModeUI(true);
      document.getElementById('posTotalSales').value = parsed.totalSales;
      document.getElementById('posDays').value = parsed.totalDays;
      document.getElementById('annualOperatingDays').value = 365;
      evaluateAndRender();
      document.getElementById('dialog-pos').close();
      announce(`Applied POS run-rate of ${fmtINR(parsed.weightedDailyAvg)}/day.`);
    });
  }

  document.addEventListener('DOMContentLoaded', wireEvents);
})(window);
