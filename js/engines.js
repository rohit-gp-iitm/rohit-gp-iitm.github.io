/**
 * Deterministic Feasibility Engines:
 * 1. LocationEngine (Resolution, Tiered Fallback, Partial-Input Assembly)
 * 2. FinancialEngine (P&L, Break-Even, Monthly EMI Schedule, DSCR, Scenarios)
 * 3. ScoringEngine (Weighted 30/25/20/15/10 Rubric + Legacy Reconciliation)
 * 4. CreditEngine (PMEGP, PMMY/MUDRA+CGFMU, CGTMSE, Stand-Up India)
 * 5. InsightsEngine (Executive Verdict, SWOT, Risk Flags, Grounded AI Prompt)
 * 6. POSParser & BacktestRunner
 */
(function (global) {
  'use strict';

  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const round1 = (n) => Math.round((Number(n) + Number.EPSILON) * 10) / 10;
  const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

  const METROS = ['chennai', 'bengaluru', 'bangalore', 'mumbai', 'delhi', 'hyderabad', 'pune', 'kolkata', 'ahmedabad', 'gurugram', 'noida'];
  const TIER2_CITIES = ['coimbatore', 'madurai', 'trichy', 'tiruchirappalli', 'salem', 'visakhapatnam', 'vizag', 'vijayawada', 'kochi', 'thiruvananthapuram', 'mysuru', 'mysore', 'nagpur', 'indore', 'jaipur', 'lucknow', 'surat', 'chandigarh', 'bhubaneswar', 'guwahati', 'tirupati'];

  function inferArchetypeFromText(text, fallbackArchetype) {
    const q = (text || '').toLowerCase();
    if (!q.trim()) return fallbackArchetype || 'tier2_commercial';
    if (/(sez|tech park|it park|world city|mwc|industrial|sipcot|tidco|electronic city|omr|whitefield|hinjewadi|madhapur|gachibowli)/.test(q)) {
      return 'industrial_corridor';
    }
    if (/(rural|village|panchayat|taluk|gram|nh\d+|highway|bypass outskirts)/.test(q)) {
      return 'rural_highway';
    }
    if (/(2nd avenue|100 feet|12th main|indiranagar|koramangala|banjara hills|jubilee hills|anna nagar|bandra|connaught|mg road|park street|high street|t\.? nagar)/.test(q)) {
      return 'metro_prime';
    }
    if (METROS.some((m) => q.includes(m))) {
      return 'metro_neighborhood';
    }
    if (TIER2_CITIES.some((c) => q.includes(c))) {
      return 'tier2_commercial';
    }
    return fallbackArchetype || 'district_town';
  }

  const LocationEngine = {
    resolve(inputs) {
      const { CURATED_LOCATIONS, MARKET_ARCHETYPES } = global.FeasibCatalog;
      let matched = null;

      if (inputs.locationId && inputs.locationId !== 'custom') {
        matched = CURATED_LOCATIONS.find((l) => l.id === inputs.locationId) || null;
      }

      if (!matched && (inputs.customLocation || inputs.city || inputs.pin)) {
        const needle = `${inputs.customLocation || ''} ${inputs.city || ''} ${inputs.locality || ''} ${inputs.pin || ''}`.toLowerCase().trim();
        matched = CURATED_LOCATIONS.find((l) =>
          (inputs.pin && l.pin === String(inputs.pin).trim()) ||
          (needle && (l.displayName.toLowerCase().includes(needle) || l.city.toLowerCase() === (inputs.city || '').toLowerCase().trim() && l.locality.toLowerCase().includes((inputs.locality || '').toLowerCase().trim())))
        ) || null;
      }

      if (matched) {
        const arch = MARKET_ARCHETYPES[matched.archetype] || MARKET_ARCHETYPES.tier2_commercial;
        return {
          mode: 'curated',
          id: matched.id,
          displayName: matched.displayName,
          state: inputs.state || matched.state,
          district: inputs.district || matched.district,
          city: inputs.city || matched.city,
          locality: inputs.locality || matched.locality,
          pin: inputs.pin || matched.pin,
          archetypeId: matched.archetype,
          archetypeLabel: arch.label,
          areaClassification: inputs.areaClassification || matched.areaClassification,
          rentPerSqft: matched.rentPerSqft,
          rentRange: matched.rentRange,
          camRatio: matched.camRatio,
          depositMonths: matched.depositMonths,
          avgBillBenchmark: matched.avgBill,
          customersPerDayBenchmark: matched.customersPerDay,
          payrollBenchmark: matched.payrollMonthly,
          utilitiesBenchmark: matched.utilitiesMonthly,
          marketingBenchmark: matched.marketingMonthly,
          adminOtherBenchmark: matched.adminOtherMonthly,
          foodCostPctBenchmark: matched.foodCostPct,
          aggregatorPctBenchmark: matched.aggregatorPct,
          projectCostBenchmark: matched.projectCostLakhs,
          depreciableBenchmark: matched.depreciableLakhs,
          competitorExamples: matched.competitorExamples,
          competitorDensityLabel: matched.competitorDensityLabel,
          catchmentSummary: matched.catchmentSummary,
          consumerHypothesis: matched.consumerHypothesis,
          operatingHours: arch.operatingHours,
          purchasingPower: arch.purchasingPower,
          demandPrior: arch.demandPrior,
          competitionPrior: arch.competitionPrior,
          riskPrior: arch.riskPrior,
          provenance: {
            sourceType: matched.sourceType,
            sourceLabel: matched.sourceLabel,
            sourceDate: matched.sourceDate,
            confidence: matched.confidence,
            scope: `Locality / PIN (${matched.pin || matched.locality})`
          }
        };
      }

      // Dynamic Tiered Archetype Resolution for any arbitrary unseen city/locality/PIN
      const combinedText = `${inputs.customLocation || ''} ${inputs.city || ''} ${inputs.locality || ''} ${inputs.district || ''}`;
      const archetypeId = inputs.archetype && inputs.archetype !== 'auto'
        ? inputs.archetype
        : inferArchetypeFromText(combinedText, 'district_town');
      const arch = MARKET_ARCHETYPES[archetypeId] || MARKET_ARCHETYPES.district_town;
      const areaClass = inputs.areaClassification || arch.areaClassification;

      const labelCity = inputs.customLocation || [inputs.locality, inputs.city, inputs.state].filter(Boolean).join(', ') || 'Custom Indian Locality';
      return {
        mode: 'archetype_fallback',
        id: 'custom',
        displayName: labelCity,
        state: inputs.state || 'Not Specified',
        district: inputs.district || inputs.city || 'Not Specified',
        city: inputs.city || labelCity,
        locality: inputs.locality || 'User-Entered Catchment',
        pin: inputs.pin || 'Not Provided',
        archetypeId,
        archetypeLabel: arch.label,
        areaClassification: areaClass,
        rentPerSqft: arch.rentPerSqft,
        rentRange: `~₹${Math.round(arch.rentPerSqft * 0.8)} – ₹${Math.round(arch.rentPerSqft * 1.25)} / sq. ft. (archetype band)`,
        camRatio: arch.camRatio,
        depositMonths: arch.depositMonths,
        avgBillBenchmark: arch.avgBill,
        customersPerDayBenchmark: arch.customersPerDay,
        payrollBenchmark: arch.payrollMonthly,
        utilitiesBenchmark: arch.utilitiesMonthly,
        marketingBenchmark: arch.marketingMonthly,
        adminOtherBenchmark: arch.adminOtherMonthly,
        foodCostPctBenchmark: arch.foodCostPct,
        aggregatorPctBenchmark: arch.aggregatorPct,
        projectCostBenchmark: arch.capexLakhs + arch.workingCapLakhs,
        depreciableBenchmark: arch.capexLakhs,
        competitorExamples: ['Local comparable outlets (field check recommended within 1.5 km radius)'],
        competitorDensityLabel: arch.competitionProfile,
        catchmentSummary: `${arch.label} catchment inferred from location attributes (${labelCity}).`,
        consumerHypothesis: arch.consumerHypothesis,
        operatingHours: arch.operatingHours,
        purchasingPower: arch.purchasingPower,
        demandPrior: arch.demandPrior,
        competitionPrior: arch.competitionPrior,
        riskPrior: arch.riskPrior,
        provenance: {
          sourceType: 'model_estimate',
          sourceLabel: `Location Archetype Estimator (${arch.label})`,
          sourceDate: '2026-10',
          confidence: 'Low-Medium (replace with local quotes/survey)',
          scope: `${areaClass.toUpperCase()} Tier Archetype Fallback`
        }
      };
    },

    /**
     * Assembles a full model input set from partial variables + location profile.
     * Supports Professor's Feedback #3 & #4 ("plug in some data -> give a model").
     */
    buildInputsFromLocation(partial, overrideExisting = false) {
      const { BUSINESS_TEMPLATES } = global.FeasibCatalog;
      const tpl = BUSINESS_TEMPLATES[partial.businessType] || BUSINESS_TEMPLATES.restaurant_casual;
      const profile = this.resolve(partial);

      const area = Number(partial.shopAreaSqft) > 0 ? Number(partial.shopAreaSqft) : tpl.defaultAreaSqft;
      const areaScale = area / 1000;
      const seats = partial.seatingCapacity !== undefined && partial.seatingCapacity !== '' && !overrideExisting
        ? Number(partial.seatingCapacity)
        : (tpl.recommendedSqftPerSeat > 0 ? Math.max(12, Math.round((area * 0.65) / tpl.recommendedSqftPerSeat)) : 0);

      // Adjust ticket, covers, food cost, and aggregator fee for business vertical + location archetype
      let ticketMult = 1.0;
      let coverMult = 1.0;
      let foodPct = profile.foodCostPctBenchmark;
      let aggPct = profile.aggregatorPctBenchmark;

      if (tpl.id === 'cafe_qsr') {
        ticketMult = 0.78;
        coverMult = 1.05;
        foodPct = clamp(round2(profile.foodCostPctBenchmark - 3.5), 22, 34);
        aggPct = round2(profile.aggregatorPctBenchmark + 0.5);
      } else if (tpl.id === 'cloud_kitchen') {
        ticketMult = 0.85;
        coverMult = 0.82;
        foodPct = round2(profile.foodCostPctBenchmark + 1.0);
        aggPct = 20.0; // Aggregator-heavy delivery commission
      } else if (tpl.id === 'retail_boutique') {
        ticketMult = 1.45;
        coverMult = 0.55;
        foodPct = 62.0; // Merchandise COGS
        aggPct = 1.5;
      }

      // Scale rent cleanly by floor area and location rent/sqft (cloud kitchen uses ~55% rent discount for back-lane/upper floor)
      const effectiveRentPerSqft = tpl.id === 'cloud_kitchen' ? profile.rentPerSqft * 0.55 : profile.rentPerSqft;
      const rentMonthly = round2((area * effectiveRentPerSqft) / 1e5);
      const camMonthly = round2(rentMonthly * profile.camRatio);

      const payrollScale = tpl.id === 'cloud_kitchen' ? 0.58 : tpl.id === 'retail_boutique' ? 0.48 : clamp(0.65 + 0.35 * areaScale, 0.55, 1.8);
      const payrollMonthly = round2(profile.payrollBenchmark * payrollScale);

      const utilScale = tpl.id === 'cloud_kitchen' ? 0.72 : clamp(0.6 + 0.4 * areaScale, 0.6, 1.8);
      const electricityMonthly = round2(profile.utilitiesBenchmark * 0.82 * utilScale);
      const waterMonthly = round2(profile.utilitiesBenchmark * 0.10 * utilScale);
      const internetMonthly = round2(Math.max(0.03, profile.utilitiesBenchmark * 0.08));

      const licencesAccPosInsMonthly = 0.16;
      const repairsMonthly = round2(0.14 * clamp(areaScale, 0.6, 1.5));
      const marketingMonthly = round2(profile.marketingBenchmark);
      const otherAdminMonthly = round2(Math.max(0.10, profile.adminOtherBenchmark - repairsMonthly - licencesAccPosInsMonthly));

      const capexLakhs = round2((area * tpl.defaultCapexPerSqft) / 1e5 * (profile.archetypeId === 'rural_highway' ? 0.68 : profile.archetypeId === 'district_town' ? 0.80 : 1.0));
      const depositLakhs = round2(rentMonthly * profile.depositMonths);
      const preOpLakhs = round2(profile.archetypeId === 'rural_highway' ? 0.75 : 1.50);
      const workingCapLakhs = round2(Math.max(2.5, (payrollMonthly + rentMonthly) * 1.5));

      const avgBill = Math.round((profile.avgBillBenchmark * ticketMult) / 5) * 5;
      const customersPerDay = Math.round(profile.customersPerDayBenchmark * coverMult * clamp(0.6 + 0.4 * areaScale, 0.65, 1.6));

      const fieldSourceMap = {};
      const pick = (key, calculatedVal, defaultSourceClass) => {
        const userVal = partial[key];
        const hasUserVal = userVal !== undefined && userVal !== null && userVal !== '' && !overrideExisting;
        fieldSourceMap[key] = hasUserVal ? 'a' : defaultSourceClass;
        return hasUserVal ? userVal : calculatedVal;
      };

      const benchmarkClass = profile.mode === 'curated'
        ? (profile.provenance.sourceType === 'actual_partial' ? 'c' : profile.provenance.sourceType === 'illustrative' ? 'e' : 'c')
        : 'd';

      const assembled = {
        ...partial,
        projectName: partial.projectName || `${tpl.name.split('/')[0].trim()} — ${profile.displayName}`,
        state: profile.state,
        district: profile.district,
        city: profile.city,
        locality: profile.locality,
        pin: profile.pin,
        areaClassification: profile.areaClassification,
        archetype: profile.archetypeId,
        shopAreaSqft: area,
        seatingCapacity: seats,
        revenueMode: partial.revenueMode || 'ticket_covers',
        avgBill: Number(pick('avgBill', avgBill, benchmarkClass)),
        customersPerDay: Number(pick('customersPerDay', customersPerDay, benchmarkClass)),
        operatingDaysMonth: Number(pick('operatingDaysMonth', tpl.defaultOpDaysMonth, 'd')),
        annualOperatingDays: Number(partial.annualOperatingDays) || (tpl.defaultOpDaysMonth * 12),
        rentMonthly: Number(pick('rentMonthly', rentMonthly, benchmarkClass)),
        camMonthly: Number(pick('camMonthly', camMonthly, benchmarkClass)),
        payrollMonthly: Number(pick('payrollMonthly', payrollMonthly, benchmarkClass)),
        electricityMonthly: Number(pick('electricityMonthly', electricityMonthly, 'd')),
        waterMonthly: Number(pick('waterMonthly', waterMonthly, 'd')),
        internetMonthly: Number(pick('internetMonthly', internetMonthly, 'd')),
        licencesAccPosInsMonthly: Number(pick('licencesAccPosInsMonthly', licencesAccPosInsMonthly, 'd')),
        repairsMonthly: Number(pick('repairsMonthly', repairsMonthly, 'd')),
        marketingMonthly: Number(pick('marketingMonthly', marketingMonthly, benchmarkClass)),
        otherAdminMonthly: Number(pick('otherAdminMonthly', otherAdminMonthly, 'd')),
        foodCostPct: Number(pick('foodCostPct', foodPct, benchmarkClass)),
        aggregatorPct: Number(pick('aggregatorPct', aggPct, benchmarkClass)),
        capexLakhs: Number(pick('capexLakhs', capexLakhs, 'd')),
        depositLakhs: Number(pick('depositLakhs', depositLakhs, benchmarkClass)),
        preOpLakhs: Number(pick('preOpLakhs', preOpLakhs, 'd')),
        workingCapLakhs: Number(pick('workingCapLakhs', workingCapLakhs, 'd')),
        depreciableOverrideLakhs: overrideExisting ? 0 : (Number(partial.depreciableOverrideLakhs) || 0),
        promoterPct: Number(partial.promoterPct) > 0 ? Number(partial.promoterPct) : 30,
        interestRate: Number(partial.interestRate) > 0 ? Number(partial.interestRate) : 11.5,
        loanTenureYears: Number(partial.loanTenureYears) > 0 ? Number(partial.loanTenureYears) : 7,
        depreciationRate: Number(partial.depreciationRate) > 0 ? Number(partial.depreciationRate) : 10,
        taxRate: partial.taxRate !== undefined && partial.taxRate !== '' ? Number(partial.taxRate) : 25,
        scoringMode: 'algorithmic_v2',
        fieldProvenance: fieldSourceMap
      };

      return { inputs: assembled, profile };
    }
  };

  /**
   * Monthly EMI reducing-balance loan amortization calculator
   */
  function computeLoanSchedule(principalLakhs, annualRatePct, tenureYears) {
    const P = Math.max(0, Number(principalLakhs) || 0);
    const years = Math.max(1, Math.round(Number(tenureYears) || 7));
    const totalMonths = years * 12;
    const annualRate = Math.max(0, Number(annualRatePct) || 0) / 100;
    const r = annualRate / 12;

    if (P === 0) {
      return {
        monthlyEMI: 0,
        annualDebtService: 0,
        year1Interest: 0,
        year1Principal: 0,
        totalInterest: 0,
        yearly: Array.from({ length: years }, (_, i) => ({
          year: i + 1, opening: 0, interest: 0, principal: 0, emiTotal: 0, closing: 0
        }))
      };
    }

    const monthlyEMI = r === 0
      ? P / totalMonths
      : (P * r * Math.pow(1 + r, totalMonths)) / (Math.pow(1 + r, totalMonths) - 1);

    let balance = P;
    let totalInterest = 0;
    const yearly = [];

    for (let y = 1; y <= years; y++) {
      const opening = balance;
      let yrInterest = 0;
      let yrPrincipal = 0;
      for (let m = 0; m < 12; m++) {
        const interestM = balance * r;
        const principalM = Math.min(balance, monthlyEMI - interestM);
        yrInterest += interestM;
        yrPrincipal += principalM;
        balance = Math.max(0, balance - principalM);
      }
      totalInterest += yrInterest;
      yearly.push({
        year: y,
        opening: round2(opening),
        interest: round2(yrInterest),
        principal: round2(yrPrincipal),
        emiTotal: round2(yrInterest + yrPrincipal),
        closing: round2(balance)
      });
    }

    return {
      monthlyEMI: round2(monthlyEMI),
      annualDebtService: round2(monthlyEMI * 12),
      year1Interest: round2(yearly[0].interest),
      year1Principal: round2(yearly[0].principal),
      totalInterest: round2(totalInterest),
      yearly
    };
  }

  const FinancialEngine = {
    calculate(inputs) {
      const revMode = inputs.revenueMode || 'ticket_covers';
      const opDaysMonth = Math.max(1, Number(inputs.operatingDaysMonth) || 30);
      const annDays = Math.max(1, Number(inputs.annualOperatingDays) || opDaysMonth * 12);
      const avgBill = Math.max(0, Number(inputs.avgBill) || 0);
      const covers = Math.max(0, Number(inputs.customersPerDay) || 0);
      const posSales = Math.max(0, Number(inputs.posTotalSales) || 0);
      const posDays = Math.max(1, Number(inputs.posDays) || 1);

      let dailyRevenueINR = 0;
      let steadyAnnualRevenue = 0;
      let steadyMonthlyRevenue = 0;

      if (revMode === 'pos_run_rate') {
        dailyRevenueINR = posSales / posDays;
        steadyAnnualRevenue = (dailyRevenueINR * annDays) / 1e5;
        steadyMonthlyRevenue = steadyAnnualRevenue / 12;
      } else {
        dailyRevenueINR = avgBill * covers;
        if (annDays === 365) {
          steadyAnnualRevenue = (dailyRevenueINR * 365) / 1e5;
          steadyMonthlyRevenue = steadyAnnualRevenue / 12;
        } else {
          const exactMonthly = (dailyRevenueINR * opDaysMonth) / 1e5;
          steadyMonthlyRevenue = exactMonthly;
          steadyAnnualRevenue = exactMonthly * (annDays / opDaysMonth);
        }
      }

      const rampFactor = inputs.applyRampUp ? 0.875 : 1.0; // Q1 70%, Q2 85%, Q3 95%, Q4 100%
      const annualRevenue = steadyAnnualRevenue * rampFactor;
      const monthlyRevenue = annualRevenue / 12;

      const foodPct = Math.max(0, Number(inputs.foodCostPct) || 0) / 100;
      const aggPct = Math.max(0, Number(inputs.aggregatorPct) || 0) / 100;
      const applyGst = Boolean(inputs.applyGstLeakage);

      // Non-ITC 18% GST on aggregator fee increases effective variable commission
      const effectiveAggPct = applyGst ? aggPct * 1.18 : aggPct;
      const totalVarRatio = foodPct + effectiveAggPct;
      const cmRatio = 1 - totalVarRatio;

      const annualFoodCost = annualRevenue * foodPct;
      const annualAggCost = annualRevenue * effectiveAggPct;
      const annualVariableCost = annualFoodCost + annualAggCost;
      const annualContribution = annualRevenue - annualVariableCost;

      const rentBaseMo = Math.max(0, Number(inputs.rentMonthly) || 0);
      const nonItcRentGstMo = applyGst ? rentBaseMo * 0.18 : 0;
      const rentEffectiveMo = rentBaseMo + nonItcRentGstMo;

      const fixedBreakdownMo = {
        rent: rentBaseMo,
        nonItcRentGst: nonItcRentGstMo,
        cam: Math.max(0, Number(inputs.camMonthly) || 0),
        payroll: Math.max(0, Number(inputs.payrollMonthly) || 0),
        electricity: Math.max(0, Number(inputs.electricityMonthly) || 0),
        water: Math.max(0, Number(inputs.waterMonthly) || 0),
        internet: Math.max(0, Number(inputs.internetMonthly) || 0),
        licencesAccPosIns: Math.max(0, Number(inputs.licencesAccPosInsMonthly) || 0),
        repairs: Math.max(0, Number(inputs.repairsMonthly) || 0),
        marketing: Math.max(0, Number(inputs.marketingMonthly) || 0),
        otherAdmin: Math.max(0, Number(inputs.otherAdminMonthly) || 0)
      };

      const monthlyFixedCost = Object.values(fixedBreakdownMo).reduce((a, b) => a + b, 0);
      const annualFixedCost = monthlyFixedCost * 12;

      const operatingSurplusAnnual = annualContribution - annualFixedCost;
      const operatingSurplusMonthly = operatingSurplusAnnual / 12;
      const ebitdaMarginPct = annualRevenue > 0 ? (operatingSurplusAnnual / annualRevenue) * 100 : 0;

      const monthlyBreakEven = cmRatio > 0 ? monthlyFixedCost / cmRatio : Infinity;
      const breakEvenPctOfSales = monthlyRevenue > 0 && Number.isFinite(monthlyBreakEven)
        ? (monthlyBreakEven / monthlyRevenue) * 100
        : Infinity;
      const monthlyHeadroom = Number.isFinite(monthlyBreakEven) ? monthlyRevenue - monthlyBreakEven : -Infinity;

      // Capital structure & project cost
      const capex = Math.max(0, Number(inputs.capexLakhs) || 0);
      const deposit = Math.max(0, Number(inputs.depositLakhs) || 0);
      const preOp = Math.max(0, Number(inputs.preOpLakhs) || 0);
      const workingCap = Math.max(0, Number(inputs.workingCapLakhs) || 0);
      const totalProjectCost = capex + deposit + preOp + workingCap;
      const depreciableBase = Number(inputs.depreciableOverrideLakhs) > 0
        ? Number(inputs.depreciableOverrideLakhs)
        : capex;

      const depRate = Math.max(0, Number(inputs.depreciationRate) || 10);
      const annualDepreciation = depreciableBase * (depRate / 100);

      const promoterPct = clamp(Number(inputs.promoterPct) || 30, 0, 100);
      const promoterAmount = totalProjectCost * (promoterPct / 100);
      const debtAmount = Math.max(0, totalProjectCost - promoterAmount);

      const loanSchedule = computeLoanSchedule(debtAmount, inputs.interestRate, inputs.loanTenureYears);
      const year1Interest = loanSchedule.year1Interest;
      const year1Principal = loanSchedule.year1Principal;

      const pbt = operatingSurplusAnnual - annualDepreciation - year1Interest;
      const taxRate = clamp(Number(inputs.taxRate) || 0, 0, 60);
      const taxProvision = pbt > 0 ? pbt * (taxRate / 100) : 0;
      const pat = pbt - taxProvision;

      // Cash Flow Available for Debt Service (CFADS = EBITDA - Tax) & DSCR
      const cfads = operatingSurplusAnnual - taxProvision;
      const annualDebtService = loanSchedule.annualDebtService;
      const dscr = annualDebtService > 0 ? cfads / annualDebtService : null;

      // Cash Break-Even (covering Fixed Opex + Debt Service + Tax)
      const monthlyCashOutflowFixed = monthlyFixedCost + (annualDebtService + taxProvision) / 12;
      const monthlyCashBreakEven = cmRatio > 0 ? monthlyCashOutflowFixed / cmRatio : Infinity;

      // Payback metrics
      const simplePaybackMonths = operatingSurplusMonthly > 0 ? totalProjectCost / operatingSurplusMonthly : null;
      const netCashAfterDebtMonthly = (cfads - annualDebtService) / 12;
      const equityPaybackMonths = netCashAfterDebtMonthly > 0 && promoterAmount > 0
        ? promoterAmount / netCashAfterDebtMonthly
        : null;

      // Capacity checks
      const area = Math.max(1, Number(inputs.shopAreaSqft) || 1000);
      const seats = Math.max(0, Number(inputs.seatingCapacity) || 0);
      const sqftPerSeat = seats > 0 ? area / seats : null;
      const tableTurnsPerDay = (revMode === 'ticket_covers' && seats > 0) ? covers / seats : null;
      const rentToRevenuePct = monthlyRevenue > 0 ? ((rentEffectiveMo + fixedBreakdownMo.cam) / monthlyRevenue) * 100 : 0;
      const payrollToRevenuePct = monthlyRevenue > 0 ? (fixedBreakdownMo.payroll / monthlyRevenue) * 100 : 0;

      // Helper to run scenario shocks cleanly
      const runScenario = (label, revMult, fixedRentMult, foodDeltaPts) => {
        const sRev = annualRevenue * revMult;
        const sFood = Math.max(0, foodPct + foodDeltaPts / 100);
        const sVarRatio = sFood + effectiveAggPct;
        const sCM = 1 - sVarRatio;
        const sContrib = sRev * sCM;
        const sFixed = annualFixedCost + (rentEffectiveMo * 12) * (fixedRentMult - 1);
        const sSurplus = sContrib - sFixed;
        const sPBT = sSurplus - annualDepreciation - year1Interest;
        const sTax = sPBT > 0 ? sPBT * (taxRate / 100) : 0;
        const sPAT = sPBT - sTax;
        const sCFADS = sSurplus - sTax;
        const sDSCR = annualDebtService > 0 ? sCFADS / annualDebtService : null;
        const sBE = sCM > 0 ? (sFixed / 12) / sCM : Infinity;
        return {
          label,
          annualRevenue: round2(sRev),
          operatingSurplusAnnual: round2(sSurplus),
          pat: round2(sPAT),
          monthlyBreakEven: Number.isFinite(sBE) ? round2(sBE) : null,
          dscr: sDSCR !== null ? round2(sDSCR) : null
        };
      };

      const scenarios = [
        runScenario('Conservative (-15% Rev, +3pp Food)', 0.85, 1.0, 3.0),
        runScenario('Volume Shock (-20% Customers)', 0.80, 1.0, 0),
        runScenario('Revenue -10%', 0.90, 1.0, 0),
        runScenario('Base Case', 1.00, 1.0, 0),
        runScenario('Revenue +10%', 1.10, 1.0, 0),
        runScenario('Optimistic (+15% Revenue)', 1.15, 1.0, 0),
        runScenario('Combined Stress (-15% Rev, +15% Rent, +3pp Food)', 0.85, 1.15, 3.0),
        runScenario('Food Inflation (+5pp COGS)', 1.00, 1.0, 5.0)
      ];

      return {
        revenueMode: revMode,
        dailyRevenueINR: Math.round(dailyRevenueINR),
        steadyMonthlyRevenue: round2(steadyMonthlyRevenue),
        steadyAnnualRevenue: round2(steadyAnnualRevenue),
        monthlyRevenue: round2(monthlyRevenue),
        annualRevenue: round2(annualRevenue),
        rampFactor,
        foodCostPct: round2(foodPct * 100),
        aggregatorPct: round2(effectiveAggPct * 100),
        annualFoodCost: round2(annualFoodCost),
        annualAggCost: round2(annualAggCost),
        annualVariableCost: round2(annualVariableCost),
        annualContribution: round2(annualContribution),
        contributionMarginPct: round2(cmRatio * 100),
        fixedBreakdownMo: Object.fromEntries(Object.entries(fixedBreakdownMo).map(([k, v]) => [k, round2(v)])),
        monthlyFixedCost: round2(monthlyFixedCost),
        annualFixedCost: round2(annualFixedCost),
        operatingSurplusMonthly: round2(operatingSurplusMonthly),
        operatingSurplusAnnual: round2(operatingSurplusAnnual),
        ebitdaMarginPct: round1(ebitdaMarginPct),
        monthlyBreakEven: Number.isFinite(monthlyBreakEven) ? round2(monthlyBreakEven) : null,
        monthlyCashBreakEven: Number.isFinite(monthlyCashBreakEven) ? round2(monthlyCashBreakEven) : null,
        breakEvenPctOfSales: Number.isFinite(breakEvenPctOfSales) ? round1(breakEvenPctOfSales) : null,
        monthlyHeadroom: Number.isFinite(monthlyHeadroom) ? round2(monthlyHeadroom) : null,
        capex: round2(capex),
        deposit: round2(deposit),
        preOp: round2(preOp),
        workingCap: round2(workingCap),
        totalProjectCost: round2(totalProjectCost),
        depreciableBase: round2(depreciableBase),
        annualDepreciation: round2(annualDepreciation),
        promoterPct: round1(promoterPct),
        promoterAmount: round2(promoterAmount),
        debtAmount: round2(debtAmount),
        loanSchedule,
        year1Interest: round2(year1Interest),
        year1Principal: round2(year1Principal),
        annualDebtService: round2(annualDebtService),
        pbt: round2(pbt),
        taxRate,
        taxProvision: round2(taxProvision),
        pat: round2(pat),
        cfads: round2(cfads),
        dscr: dscr !== null ? round2(dscr) : null,
        simplePaybackMonths: simplePaybackMonths !== null ? round1(simplePaybackMonths) : null,
        equityPaybackMonths: equityPaybackMonths !== null ? round1(equityPaybackMonths) : null,
        sqftPerSeat: sqftPerSeat !== null ? round1(sqftPerSeat) : null,
        tableTurnsPerDay: tableTurnsPerDay !== null ? round2(tableTurnsPerDay) : null,
        rentToRevenuePct: round1(rentToRevenuePct),
        payrollToRevenuePct: round1(payrollToRevenuePct),
        rocePct: totalProjectCost > 0 ? round1(((operatingSurplusAnnual - annualDepreciation) / totalProjectCost) * 100) : 0,
        scenarios
      };
    }
  };

  /**
   * Five-Factor AI Scoring Methodology (30 / 25 / 20 / 15 / 10 = 100)
   * Computes algorithmic rubric scores and reconciles with legacy historical scores when present.
   */
  const ScoringEngine = {
    evaluate(inputs, profile, fin) {
      // 1. Demand (Max 30): Base location prior + revenue realization strength
      const demandBase = profile.demandPrior || 23;
      const revStrengthAdj = fin.monthlyRevenue >= 20 ? 3 : fin.monthlyRevenue >= 13 ? 1 : fin.monthlyRevenue < 9 ? -2 : 0;
      const demandAlgo = clamp(Math.round(demandBase + revStrengthAdj), 8, 30);

      // 2. Competition (Max 25): Base competition prior + pricing headroom
      const compBase = profile.competitionPrior || 16;
      const compAdj = fin.rentToRevenuePct <= 7 ? 1 : fin.rentToRevenuePct >= 13 ? -1 : 0;
      const competitionAlgo = clamp(Math.round(compBase + compAdj), 6, 25);

      // 3. Financial Feasibility (Max 20): Sub-indicators from CM%, BE headroom, DSCR, & downside stress
      let finScore = 0;
      // CM% (0-4)
      finScore += fin.contributionMarginPct >= 65 ? 4 : fin.contributionMarginPct >= 55 ? 3 : fin.contributionMarginPct >= 40 ? 2 : 1;
      // Break-even utilization (0-6)
      const bePct = fin.breakEvenPctOfSales ?? 100;
      finScore += bePct <= 45 ? 6 : bePct <= 60 ? 5 : bePct <= 75 ? 3 : bePct <= 90 ? 2 : 0;
      // DSCR (0-5)
      const dscr = fin.dscr ?? 2.0;
      finScore += dscr >= 2.0 ? 5 : dscr >= 1.5 ? 4 : dscr >= 1.25 ? 3 : dscr >= 1.0 ? 1 : 0;
      // Combined stress survival (0-5)
      const stressCase = fin.scenarios.find((s) => s.label.startsWith('Combined Stress'));
      const stressSurplus = stressCase ? stressCase.operatingSurplusAnnual : fin.operatingSurplusAnnual;
      finScore += stressSurplus >= fin.annualDebtService * 1.25 ? 5 : stressSurplus > fin.annualDebtService ? 4 : stressSurplus > 0 ? 2 : 0;
      const financialAlgo = clamp(finScore, 0, 20);

      // 4. Skill Match (Max 15): Promoter experience + staffing & format readiness
      const exp = Math.max(0, Number(inputs.promoterExperienceYears) || 0);
      const expPts = exp >= 5 ? 9 : exp >= 3 ? 7 : exp >= 1 ? 5 : 3;
      const complexityPenalty = profile.archetypeId === 'metro_prime' && exp < 2 ? -1 : 0;
      const staffPlanPts = fin.fixedBreakdownMo.payroll > 0 ? 5 : 2;
      const skillAlgo = clamp(expPts + staffPlanPts + complexityPenalty, 4, 15);

      // 5. Risk (Max 10): Inverted risk deductions (data provenance, rent burden, capacity, concentration)
      let riskPts = 9;
      if (profile.provenance.sourceType === 'illustrative' || profile.provenance.sourceType === 'model_estimate') riskPts -= 1;
      if (fin.rentToRevenuePct > 12) riskPts -= 1;
      if (fin.sqftPerSeat !== null && fin.sqftPerSeat < 10) riskPts -= 1;
      if (profile.archetypeId === 'industrial_corridor') riskPts -= 1; // Weekend demand concentration
      if (inputs.revenueMode === 'pos_run_rate') riskPts -= 0.5; // Missing stock reconciliation
      const riskAlgo = clamp(Math.round(riskPts), 2, 10);

      const algoTotal = demandAlgo + competitionAlgo + financialAlgo + skillAlgo + riskAlgo;

      const useLegacy = inputs.scoringMode === 'legacy_backtest' && inputs.legacyScores;
      const active = useLegacy
        ? {
            demand: inputs.legacyScores.demand,
            competition: inputs.legacyScores.competition,
            financial: inputs.legacyScores.financial,
            skill: inputs.legacyScores.skill,
            risk: inputs.legacyScores.risk,
            total: inputs.legacyScores.demand + inputs.legacyScores.competition + inputs.legacyScores.financial + inputs.legacyScores.skill + inputs.legacyScores.risk
          }
        : {
            demand: demandAlgo,
            competition: competitionAlgo,
            financial: financialAlgo,
            skill: skillAlgo,
            risk: riskAlgo,
            total: algoTotal
          };

      // Pure Location-Only Score (85 pts excluding 15-pt Skill Match, normalized to /100)
      const locationOnlyRaw = active.demand + active.competition + active.financial + active.risk;
      const locationOnlyNormalized = round1((locationOnlyRaw / 85) * 100);

      let band = 'Moderate / Conditional';
      if (active.total >= 80) band = 'Strong Illustrative Fit (Verify Local Quotes)';
      else if (active.total >= 70) band = 'Favourable with Managed Risks';
      else if (active.total >= 55) band = 'Marginal — Needs Cost or Concept Revision';
      else band = 'High Risk / Weak Feasibility';

      return {
        mode: useLegacy ? 'Legacy Case Version (Preserved)' : 'Algorithmic Rubric v2.0',
        active,
        algorithmic: {
          demand: demandAlgo,
          competition: competitionAlgo,
          financial: financialAlgo,
          skill: skillAlgo,
          risk: riskAlgo,
          total: algoTotal
        },
        locationOnlyNormalized,
        band,
        subIndicators: [
          { factor: 'Demand (30%)', score: active.demand, max: 30, rationale: `${profile.archetypeLabel} catchment prior + projected monthly sales ₹${fin.monthlyRevenue} L` },
          { factor: 'Competition (25%)', score: active.competition, max: 25, rationale: `${profile.competitorDensityLabel}; rent-to-revenue ${fin.rentToRevenuePct}%` },
          { factor: 'Financial Feasibility (20%)', score: active.financial, max: 20, rationale: `CM ${fin.contributionMarginPct}%, Break-even ${fin.breakEvenPctOfSales ?? 'N/A'}% of sales, DSCR ${fin.dscr ?? 'N/A'}x` },
          { factor: 'Skill Match (15%)', score: active.skill, max: 15, rationale: `${inputs.promoterExperienceYears || 0} yrs promoter experience + ₹${fin.fixedBreakdownMo.payroll} L/mo staffing plan` },
          { factor: 'Risk Profile (10%)', score: active.risk, max: 10, rationale: `Provenance: ${profile.provenance.confidence}; density ${fin.sqftPerSeat ?? 'N/A'} sq.ft/seat` }
        ]
      };
    }
  };

  const CreditEngine = {
    evaluate(inputs, profile, fin) {
      const { CREDIT_RULES } = global.FeasibCatalog;
      const projectCost = fin.totalProjectCost;
      const debt = fin.debtAmount;
      const promoterPct = fin.promoterPct;
      const dscr = fin.dscr;
      const wcSharePct = projectCost > 0 ? round1((fin.workingCap / projectCost) * 100) : 0;
      const isGreenfield = (inputs.businessStage || 'greenfield') === 'greenfield';
      const areaClass = (inputs.areaClassification || profile.areaClassification || 'urban').toLowerCase();
      const isRural = areaClass === 'rural';
      const isSpecial = (inputs.specialCategory || 'general') !== 'general';
      const isWomanOrScSt = ['woman', 'sc_st'].includes(inputs.specialCategory || 'general');

      // 1. PMEGP Assessment
      const pmegpRule = CREDIT_RULES.schemes[0];
      const pmegpCap = isGreenfield ? pmegpRule.maxProjectCostNewServiceLakhs : pmegpRule.maxProjectCostUpgradeServiceLakhs;
      const rateKey = `${isRural ? 'rural' : 'urban'}_${isSpecial ? 'special' : 'general'}`;
      const subsidyInfo = pmegpRule.subsidyRates[rateKey];
      const pmegpMatched = [];
      const pmegpUnmet = [];

      if (projectCost <= pmegpCap) pmegpMatched.push(`Project cost ₹${projectCost} L is within ₹${pmegpCap} L service-sector cap`);
      else pmegpUnmet.push(`Project cost ₹${projectCost} L exceeds ₹${pmegpCap} L service-sector limit (excess ₹${round2(projectCost - pmegpCap)} L)`);

      if (wcSharePct <= pmegpRule.maxWorkingCapitalSharePct) pmegpMatched.push(`Working capital share (${wcSharePct}%) is ≤ 60% limit`);
      else pmegpUnmet.push(`Working capital share (${wcSharePct}%) exceeds 60% service-sector cap`);

      if (!isGreenfield && inputs.businessStage === 'existing') {
        pmegpMatched.push('Existing profitable unit upgradation cap (₹25 L) checked; strictly verify prior PMEGP/MUDRA repayment eligibility');
      } else {
        pmegpMatched.push(`New greenfield unit qualifies for ${subsidyInfo.subsidyPct}% margin money subsidy (${isRural ? 'Rural' : 'Urban'}, ${isSpecial ? 'Special' : 'General'})`);
      }

      const pmegpStatus = pmegpUnmet.length === 0 ? 'Potentially Eligible' : 'Ineligible at Current Project Cost';

      // 2. PMMY / MUDRA + CGFMU Assessment
      const mudraRule = CREDIT_RULES.schemes[1];
      let mudraTier = null;
      const mudraMatched = [];
      const mudraUnmet = [];
      if (debt <= 0) {
        mudraUnmet.push('Zero debt requested (100% promoter-funded)');
      } else if (debt <= 0.5) {
        mudraTier = 'Shishu (Up to ₹50,000)';
        mudraMatched.push(`Debt ₹${debt} L fits Shishu tier with CGFMU collateral-free cover`);
      } else if (debt <= 5) {
        mudraTier = 'Kishor (₹50,001 – ₹5 L)';
        mudraMatched.push(`Debt ₹${debt} L fits Kishor tier with CGFMU collateral-free cover`);
      } else if (debt <= 10) {
        mudraTier = 'Tarun (₹5 L – ₹10 L)';
        mudraMatched.push(`Debt ₹${debt} L fits Tarun tier with CGFMU collateral-free cover`);
      } else if (debt <= 20) {
        mudraTier = 'Tarun Plus (₹10 L – ₹20 L)';
        if (inputs.priorTarunRepaid) {
          mudraMatched.push(`Debt ₹${debt} L fits Tarun Plus (repeat borrower with repaid Tarun loan confirmed)`);
        } else {
          mudraUnmet.push(`Debt ₹${debt} L requires Tarun Plus tier, which is restricted to repeat borrowers who fully repaid an earlier Tarun loan`);
        }
      } else {
        mudraUnmet.push(`Debt requirement ₹${debt} L exceeds PMMY/MUDRA ₹20 L maximum ceiling`);
      }

      // 3. CGTMSE MSME Term Loan + Working Capital
      const cgtmseMatched = [];
      const cgtmseUnmet = [];
      const cgtmseMissing = ['Formal property lease quotation, bank KYC, CIBIL check, and lender credit appraisal'];
      if (debt > 0 && debt <= 500) cgtmseMatched.push(`Debt ₹${debt} L falls within CGTMSE guarantee coverage limit (up to ₹500 L)`);
      if (promoterPct >= 20) cgtmseMatched.push(`Promoter margin ${promoterPct}% meets standard 20–25% MSME norm`);
      else cgtmseUnmet.push(`Promoter margin ${promoterPct}% is below typical 20% MSME norm`);
      if (dscr === null || dscr >= 1.25) cgtmseMatched.push(`Indicative Year-1 DSCR (${dscr ?? 'N/A'}x) exceeds typical 1.25x lender threshold`);
      else cgtmseUnmet.push(`Indicative DSCR (${dscr}x) is below 1.25x lender comfort threshold`);

      // 4. Stand-Up India
      const suMatched = [];
      const suUnmet = [];
      const suMissing = [];
      if (debt >= 10 && debt <= 100) suMatched.push(`Debt ₹${debt} L fits ₹10 L – ₹100 L composite loan band`);
      else suUnmet.push(`Debt ₹${debt} L outside ₹10 L – ₹100 L Stand-Up India window`);
      if (isGreenfield) suMatched.push('Greenfield enterprise criterion satisfied');
      else suUnmet.push('Ineligible: Stand-Up India applies strictly to greenfield units (not existing cafés)');

      if (isWomanOrScSt) suMatched.push('Borrower category voluntarily flagged as SC/ST or Woman entrepreneur (≥51% stake required)');
      else if (inputs.specialCategory === 'general') suUnmet.push('Requires SC/ST or Woman entrepreneur holding ≥51% equity (currently set to General)');
      else suMissing.push('Borrower category not voluntarily specified');

      const pathways = [
        {
          id: 'cgtmse_msme',
          name: 'MSME Term Loan + Working Capital (CGTMSE)',
          status: debt > 0 && cgtmseUnmet.length === 0 ? 'Primary Recommended Pathway' : debt === 0 ? 'Not Needed (Self-Funded)' : 'Conditional / Review Gaps',
          matched: cgtmseMatched,
          unmet: cgtmseUnmet,
          missing: cgtmseMissing,
          note: 'Standard bank route for ₹20L–₹500L MSE loans; annual CGTMSE guarantee fee applies to effective borrowing cost.',
          effectiveDate: CREDIT_RULES.schemes[2].effectiveDate
        },
        {
          id: 'pmegp',
          name: 'PMEGP Margin-Money Subsidy Loan',
          status: pmegpStatus,
          matched: pmegpMatched,
          unmet: pmegpUnmet,
          missing: ['Minimum 8th-pass educational proof (for projects > ₹5 L)', 'EDP training certificate post-sanction'],
          note: `Subsidy rate for ${isRural ? 'Rural' : 'Urban'} / ${isSpecial ? 'Special' : 'General'} = ${subsidyInfo.subsidyPct}% (Own contribution ${subsidyInfo.ownContributionPct}%). ${projectCost > pmegpCap ? `Optimization tip: Scoping capex+WC down to ≤₹${pmegpCap} L could unlock ~₹${round2(pmegpCap * subsidyInfo.subsidyPct / 100)} L subsidy.` : `Potential subsidy ~₹${round2(projectCost * subsidyInfo.subsidyPct / 100)} L.`}`,
          effectiveDate: CREDIT_RULES.schemes[0].effectiveDate
        },
        {
          id: 'pmmy_mudra',
          name: `PMMY / MUDRA (${mudraTier || 'Up to ₹20 L'})`,
          status: mudraUnmet.length === 0 && mudraTier ? 'Potentially Eligible' : 'Outside Scheme Ceiling / Criteria',
          matched: mudraMatched,
          unmet: mudraUnmet,
          missing: ['Business vintage & prior Mudra/Tarun repayment statement if applying under Tarun Plus'],
          note: 'Backed by CGFMU (collateral-free). First-time borrowers cap at ₹10 L (Tarun); ₹10–20 L Tarun Plus requires prior repaid Tarun loan.',
          effectiveDate: CREDIT_RULES.schemes[1].effectiveDate
        },
        {
          id: 'standup_india',
          name: 'Stand-Up India (Composite Term + WC)',
          status: suUnmet.length === 0 ? 'Potentially Eligible' : 'Criteria Unmet / Check Category',
          matched: suMatched,
          unmet: suUnmet,
          missing: suMissing,
          note: 'Strictly greenfield enterprises with ≥51% shareholding by SC/ST or Woman entrepreneur (voluntarily supplied only).',
          effectiveDate: CREDIT_RULES.schemes[3].effectiveDate
        }
      ];

      const checklist = [
        { item: 'Promoter KYC, PAN, Aadhaar & Net-Worth Statement', category: 'Borrower' },
        { item: 'Entity Constitution Proof (Proprietorship / Partnership Deed / LLP / Pvt Ltd)', category: 'Entity' },
        { item: 'Signed Lease Agreement / Property Rent & Deposit Quotation', category: 'Premises' },
        { item: 'Equipment, Civil Fit-Out & Furniture Vendor Quotations', category: 'Project Cost' },
        { item: 'Detailed Project Report (DPR) with Cash Flow & DSCR Schedule', category: 'Financial' },
        { item: 'FSSAI State/Basic Registration or Licence', category: 'Regulatory' },
        { item: 'Municipal Shop & Establishment / Trade Licence + Fire NOC (if applicable)', category: 'Regulatory' },
        { item: 'GST Registration Assessment (Note: 5% restaurant GST has no Input Tax Credit)', category: 'Tax' }
      ];

      return {
        rulesVersion: CREDIT_RULES.version,
        effectiveNote: CREDIT_RULES.effectiveNote,
        recommendedStructure: {
          projectCost: fin.totalProjectCost,
          promoterContribution: fin.promoterAmount,
          termLoanComponent: round2(Math.max(0, fin.debtAmount - fin.workingCap * 0.5)),
          workingCapitalLimit: round2(Math.min(fin.debtAmount, fin.workingCap * 0.5)),
          totalDebt: fin.debtAmount
        },
        pathways,
        checklist
      };
    }
  };

  const InsightsEngine = {
    generate(inputs, profile, fin, scoring, credit) {
      const alerts = [];
      const swot = { strengths: [], weaknesses: [], opportunities: [], threats: [] };
      const levers = [];

      // Physical & Economic Sanity Alerts
      if (fin.sqftPerSeat !== null && fin.sqftPerSeat < 10) {
        alerts.push({
          severity: 'warning',
          title: 'Seating Density Alert',
          detail: `${inputs.seatingCapacity} seats in ${inputs.shopAreaSqft} sq. ft. equals ${fin.sqftPerSeat} sq. ft./seat (including kitchen/wash space). Casual dining typically requires 12–16 sq. ft./seat (~${Math.round(inputs.shopAreaSqft * 0.65 / 14)} seats).`
        });
      }
      if (fin.tableTurnsPerDay !== null && fin.tableTurnsPerDay > 3.5) {
        alerts.push({
          severity: 'info',
          title: 'High Table-Turn Dependency',
          detail: `${inputs.customersPerDay} covers/day across ${inputs.seatingCapacity} seats requires ${fin.tableTurnsPerDay}x average daily seat turns; verify whether takeaway/delivery accounts for part of volume.`
        });
      }
      if (!inputs.applyGstLeakage && inputs.businessType !== 'retail_boutique') {
        alerts.push({
          severity: 'info',
          title: 'GST Non-ITC Sensitivity Not Active',
          detail: `Indian restaurants under the 5% GST slab cannot claim Input Tax Credit on commercial rent (18% GST = ₹${round2(fin.fixedBreakdownMo.rent * 0.18)} L/mo) or aggregator fees. Toggle "India Non-ITC GST Leakage" to stress-test cash margins.`
        });
      }
      if (fin.ebitdaMarginPct > 28) {
        alerts.push({
          severity: 'warning',
          title: 'High Operating Margin vs. Industry Norm',
          detail: `Projected EBITDA margin (${fin.ebitdaMarginPct}%) exceeds typical steady-state casual dining benchmarks (12–20%). Validate wastage, staff meals, PF/ESIC, and Year-1 ramp-up.`
        });
      }
      if (profile.provenance.sourceType !== 'actual_partial') {
        alerts.push({
          severity: 'info',
          title: 'Benchmark / Estimate Evidence Basis',
          detail: `Location benchmarks carry provenance "${profile.provenance.sourceLabel}" (${profile.provenance.confidence}). Obtain signed broker rent quotes and local footfall counts prior to capital commitment.`
        });
      }

      // SWOT Synthesis strictly grounded in calculated figures
      if ((fin.breakEvenPctOfSales ?? 100) <= 55) {
        swot.strengths.push(`Healthy break-even cushion: operating break-even is ${fin.breakEvenPctOfSales}% of projected monthly sales (₹${fin.monthlyBreakEven} L vs ₹${fin.monthlyRevenue} L).`);
      } else {
        swot.weaknesses.push(`Elevated break-even threshold at ${fin.breakEvenPctOfSales ?? 'N/A'}% of projected monthly sales leaves thinner downside buffer.`);
      }
      if (fin.dscr !== null && fin.dscr >= 2.0) {
        swot.strengths.push(`Strong debt servicing capacity: Year-1 indicative DSCR is ${fin.dscr}x against annual debt service of ₹${fin.annualDebtService} L.`);
      } else if (fin.dscr !== null && fin.dscr < 1.25) {
        swot.weaknesses.push(`Weak debt coverage: Year-1 DSCR (${fin.dscr}x) falls below the 1.25x MSME banking benchmark.`);
      }
      if (fin.rentToRevenuePct <= 8.5) {
        swot.strengths.push(`Efficient occupancy cost: rent + CAM represents ${fin.rentToRevenuePct}% of revenue (within the healthy <10% F&B band).`);
      } else {
        swot.weaknesses.push(`High rental drag: rent + CAM absorbs ${fin.rentToRevenuePct}% of projected monthly sales.`);
      }
      if (fin.payrollToRevenuePct > 24) {
        swot.weaknesses.push(`Heavy fixed payroll burden at ${fin.payrollToRevenuePct}% of revenue requires tighter shift scheduling.`);
      }

      swot.opportunities.push(`Catchment fit (${profile.archetypeLabel}): ${profile.consumerHypothesis}`);
      if (fin.totalProjectCost > 20 && fin.totalProjectCost <= 32 && (inputs.businessStage || 'greenfield') === 'greenfield') {
        swot.opportunities.push(`Scoping project cost down from ₹${fin.totalProjectCost} L to ≤₹20 L could unlock PMEGP margin-money subsidy (${inputs.areaClassification === 'rural' ? '25–35%' : '15–25%'}).`);
      } else if (inputs.areaClassification === 'rural' && fin.totalProjectCost <= 20) {
        swot.opportunities.push('Rural location classification unlocks 25%–35% PMEGP margin-money subsidy under service-sector rules.');
      }

      const stress = fin.scenarios.find((s) => s.label.startsWith('Combined Stress'));
      if (stress) {
        swot.threats.push(`Combined stress (-15% sales, +15% rent, +3pp food cost) lowers operating surplus to ₹${stress.operatingSurplusAnnual} L (DSCR ${stress.dscr ?? 'N/A'}x).`);
      }
      swot.threats.push(`Local competitive risk: ${profile.competitorDensityLabel}.`);

      // Strategic Optimization Levers
      if (fin.totalProjectCost > 20 && (inputs.businessStage || 'greenfield') === 'greenfield') {
        levers.push(`Credit Lever: Project cost (₹${fin.totalProjectCost} L) exceeds PMEGP's ₹20 L new service-unit ceiling and MUDRA's ₹10–20 L debt ceiling; target CGTMSE MSME Term Loan or phase capex down to ₹20 L.`);
      }
      if (fin.sqftPerSeat !== null && fin.sqftPerSeat < 10) {
        const realisticSeats = Math.round((inputs.shopAreaSqft * 0.65) / 14);
        levers.push(`Layout Lever: Re-calibrate seating to ~${realisticSeats} comfortable seats for ${inputs.shopAreaSqft} sq. ft. and emphasize takeaway/delivery to sustain ${inputs.customersPerDay || 'target'} daily orders.`);
      }
      if (!inputs.applyRampUp) {
        levers.push(`Cash Buffer Lever: Enabling Year-1 ramp-up (87.5% realization) reduces Year-1 revenue to ₹${round2(fin.steadyAnnualRevenue * 0.875)} L; ensure ₹${fin.workingCap} L working capital covers initial 3–4 months.`);
      }

      const verdict = `For "${inputs.projectName}" in ${profile.displayName} (${profile.archetypeLabel}), the model projects ₹${fin.monthlyRevenue} L/month revenue, ₹${fin.operatingSurplusAnnual} L/year operating surplus (${fin.ebitdaMarginPct}% EBITDA margin), and an operating break-even of ₹${fin.monthlyBreakEven ?? 'N/A'} L/month (${fin.breakEvenPctOfSales ?? 'N/A'}% of sales). On ₹${fin.totalProjectCost} L project cost (₹${fin.debtAmount} L debt), indicative Year-1 PAT is ₹${fin.pat} L with ${fin.dscr ?? 'N/A'}x DSCR. Feasibility score: ${scoring.active.total}/100 (${scoring.band}; Location-Only Score: ${scoring.locationOnlyNormalized}/100).`;

      const groundedPrompt = [
        'You are an EMBA business feasibility & MSME credit advisor. Use ONLY the validated JSON figures below—do not invent rents, costs, competitors, or scheme limits.',
        '',
        JSON.stringify({
          project: inputs.projectName,
          location: { name: profile.displayName, archetype: profile.archetypeLabel, classification: profile.areaClassification, provenance: profile.provenance },
          financials: {
            monthlyRevenueLakhs: fin.monthlyRevenue,
            annualRevenueLakhs: fin.annualRevenue,
            contributionMarginPct: fin.contributionMarginPct,
            operatingSurplusAnnualLakhs: fin.operatingSurplusAnnual,
            monthlyBreakEvenLakhs: fin.monthlyBreakEven,
            projectCostLakhs: fin.totalProjectCost,
            debtLakhs: fin.debtAmount,
            year1PATLakhs: fin.pat,
            dscr: fin.dscr
          },
          scoring: { mode: scoring.mode, breakdown: scoring.active, locationOnlyNormalized: scoring.locationOnlyNormalized },
          creditPathways: credit.pathways.map((p) => ({ name: p.name, status: p.status, matched: p.matched, unmet: p.unmet }))
        }, null, 2)
      ].join('\n');

      return { verdict, alerts, swot, levers, groundedPrompt };
    }
  };

  /**
   * Parses raw POS daily or monthly sales text/CSV (like Case 2 Bengaluru)
   */
  const POSParser = {
    parse(rawText) {
      const lines = (rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      let totalSales = 0;
      let totalDays = 0;
      const rows = [];

      for (const line of lines) {
        if (/^(month|date|period|label)/i.test(line)) continue; // header
        const parts = line.split(/[,\t|;]+/).map((p) => p.trim());
        if (parts.length >= 3) {
          // Format: Label, Days, Sales
          const days = Number(parts[1].replace(/[^\d.]/g, ''));
          const sales = Number(parts[2].replace(/[^\d.]/g, ''));
          if (days > 0 && sales >= 0) {
            totalDays += days;
            totalSales += sales;
            rows.push({ label: parts[0], days, sales });
          }
        } else if (parts.length === 2) {
          // Format: Date/Label, Daily Sales (assumes 1 day)
          const sales = Number(parts[1].replace(/[^\d.]/g, ''));
          if (!Number.isNaN(sales) && sales > 0) {
            totalDays += 1;
            totalSales += sales;
            rows.push({ label: parts[0], days: 1, sales });
          }
        }
      }

      return {
        rowCount: rows.length,
        totalDays,
        totalSales: round2(totalSales),
        weightedDailyAvg: totalDays > 0 ? Math.round(totalSales / totalDays) : 0,
        rows
      };
    }
  };

  /**
   * Runs automated back-tests across all 6 preserved reference cases
   */
  const BacktestRunner = {
    runAll() {
      const { REFERENCE_CASES } = global.FeasibCatalog;
      return REFERENCE_CASES.map((rc) => {
        const profile = LocationEngine.resolve(rc.inputs);
        const fin = FinancialEngine.calculate(rc.inputs);
        const score = ScoringEngine.evaluate(rc.inputs, profile, fin);

        const exp = rc.expectedReportValues;
        const checks = [
          { metric: 'Monthly Revenue (₹ L)', expected: exp.monthlyRevenue, actual: fin.monthlyRevenue, tol: 0.02 },
          { metric: 'Annual Revenue (₹ L)', expected: exp.annualRevenue, actual: fin.annualRevenue, tol: 0.05 },
          { metric: 'Annual Op. Surplus (₹ L)', expected: exp.operatingSurplusAnnual, actual: fin.operatingSurplusAnnual, tol: 0.10, note: rc.id === 'ref-c1-srikakulam' ? 'C1 report multiplied rounded ₹3.83L × 12 = ₹45.96L vs exact ₹45.90L' : '' },
          { metric: 'Project Cost (₹ L)', expected: exp.projectCost, actual: fin.totalProjectCost, tol: 0.01 },
          { metric: 'AI Score (/100)', expected: exp.aiScore, actual: score.active.total, tol: 0 }
        ];
        if (exp.monthlyBreakEven !== null && exp.monthlyBreakEven !== undefined) {
          checks.push({ metric: 'Monthly Break-Even (₹ L)', expected: exp.monthlyBreakEven, actual: fin.monthlyBreakEven, tol: 0.02 });
        }
        if (exp.patAnnual !== undefined) {
          checks.push({ metric: 'Indicative PAT (₹ L)', expected: exp.patAnnual, actual: fin.pat, tol: 0.05 });
        }

        const enriched = checks.map((c) => {
          const delta = round2(c.actual - c.expected);
          const pass = Math.abs(delta) <= c.tol;
          return { ...c, delta, pass };
        });

        return {
          id: rc.id,
          title: rc.title,
          caseGroup: rc.caseGroup,
          allPassed: enriched.every((c) => c.pass),
          checks: enriched
        };
      });
    }
  };

  global.FeasibEngines = {
    LocationEngine,
    FinancialEngine,
    ScoringEngine,
    CreditEngine,
    InsightsEngine,
    POSParser,
    BacktestRunner,
    round2,
    round1
  };
})(window);
