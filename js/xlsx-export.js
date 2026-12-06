/**
 * Zero-Dependency Client-Side Multi-Sheet Excel (.xlsx) Generator
 * Produces valid ECMA-376 OpenXML workbooks packaged in a standard STORE ZIP archive
 * so multiple worksheets download natively on static GitHub Pages without a backend.
 */
(function (global) {
  'use strict';

  // Standard IEEE 802.3 CRC-32 lookup table
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function encodeUTF8(str) {
    return new TextEncoder().encode(String(str));
  }

  function escapeXml(val) {
    return String(val)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colLetter(colIdx) {
    let n = colIdx + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function sanitizeSheetName(name, usedNames) {
    let clean = String(name || 'Sheet')
      .replace(/[:\\/?*\[\]]/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet';
    let candidate = clean;
    let suffix = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      const tag = `_${suffix++}`;
      candidate = clean.slice(0, 31 - tag.length) + tag;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  }

  function buildWorksheetXml(rows) {
    const colWidths = [];
    rows.forEach((row) => {
      if (!Array.isArray(row)) return;
      row.forEach((cell, cIdx) => {
        const raw = (cell && typeof cell === 'object' && 'v' in cell) ? cell.v : cell;
        const len = raw === null || raw === undefined ? 0 : String(raw).length;
        colWidths[cIdx] = Math.min(58, Math.max(colWidths[cIdx] || 10, len + 4));
      });
    });

    const colsXml = colWidths.length
      ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
      : '';

    const sheetRowsXml = rows.map((row, rIdx) => {
      if (!Array.isArray(row) || row.length === 0) {
        return `<row r="${rIdx + 1}"/>`;
      }
      const cellsXml = row.map((cell, cIdx) => {
        const ref = `${colLetter(cIdx)}${rIdx + 1}`;
        const isObj = cell && typeof cell === 'object' && !Array.isArray(cell);
        const val = isObj ? cell.v : cell;
        const style = isObj && cell.s !== undefined ? cell.s : (rIdx === 0 ? 1 : 0);

        if (val === null || val === undefined || val === '') {
          return `<c r="${ref}" s="${style}"/>`;
        }
        if (typeof val === 'number' && Number.isFinite(val)) {
          const numStyle = isObj && cell.s !== undefined ? cell.s : (Number.isInteger(val) ? style : 3);
          return `<c r="${ref}" s="${numStyle}"><v>${val}</v></c>`;
        }
        return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
      }).join('');
      return `<row r="${rIdx + 1}">${cellsXml}</row>`;
    }).join('');

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      colsXml +
      `<sheetData>${sheetRowsXml}</sheetData>` +
      `</worksheet>`;
  }

  function buildStylesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<fonts count="2">` +
      `<font><sz val="11"/><name val="Calibri"/></font>` +
      `<font><b/><sz val="11"/><name val="Calibri"/></font>` +
      `</fonts>` +
      `<fills count="4">` +
      `<fill><patternFill patternType="none"/></fill>` +
      `<fill><patternFill patternType="gray125"/></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill>` +
      `</fills>` +
      `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="4">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
      `<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
      `<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
      `</cellXfs>` +
      `</styleSheet>`;
  }

  /**
   * Packages an array of { name, bytes } into a valid STORE (uncompressed) ZIP Uint8Array
   */
  function createZip(entries) {
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    const now = new Date();
    const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

    for (const entry of entries) {
      const nameBytes = encodeUTF8(entry.name);
      const data = entry.bytes;
      const crc = crc32(data);

      // Local file header (30 bytes + name)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);          // version needed
      lv.setUint16(6, 0x0800, true);      // UTF-8 filename flag
      lv.setUint16(8, 0, true);           // STORE (no compression)
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localChunks.push(localHeader, data);

      // Central directory header (46 bytes + name)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);

      centralChunks.push(centralHeader);
      offset += localHeader.length + data.length;
    }

    const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const chunk of localChunks) { out.set(chunk, pos); pos += chunk.length; }
    for (const chunk of centralChunks) { out.set(chunk, pos); pos += chunk.length; }
    out.set(eocd, pos);
    return out;
  }

  /**
   * Builds a multi-sheet .xlsx Uint8Array from [{ name, rows }]
   */
  function buildWorkbookBytes(sheets) {
    const usedNames = new Set();
    const normalizedSheets = sheets.map((s) => ({
      name: sanitizeSheetName(s.name, usedNames),
      rows: s.rows || []
    }));

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      normalizedSheets.map((_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      ).join('') +
      `</Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`;

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets>` +
      normalizedSheets.map((s, i) =>
        `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
      ).join('') +
      `</sheets></workbook>`;

    const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      normalizedSheets.map((_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      ).join('') +
      `<Relationship Id="rId${normalizedSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`;

    const zipEntries = [
      { name: '[Content_Types].xml', bytes: encodeUTF8(contentTypes) },
      { name: '_rels/.rels', bytes: encodeUTF8(rootRels) },
      { name: 'xl/workbook.xml', bytes: encodeUTF8(workbookXml) },
      { name: 'xl/_rels/workbook.xml.rels', bytes: encodeUTF8(workbookRels) },
      { name: 'xl/styles.xml', bytes: encodeUTF8(buildStylesXml()) }
    ];

    normalizedSheets.forEach((s, i) => {
      zipEntries.push({
        name: `xl/worksheets/sheet${i + 1}.xml`,
        bytes: encodeUTF8(buildWorksheetXml(s.rows))
      });
    });

    return createZip(zipEntries);
  }

  /**
   * Builds all 7 structured sheets for a feasibility run + saved history
   */
  function exportFeasibilityWorkbook(res, historyList = []) {
    const { inputs, locationProfile: prof, financials: fin, scoring, credit, insights } = res;
    const h = (v) => ({ v, s: 1 });
    const tot = (v) => ({ v, s: 2 });

    // Sheet 1: Executive Summary
    const summaryRows = [
      [h('Location-Agnostic Business Feasibility & Credit Advisory Report'), h('')],
      ['Program & Institution', 'EMBA Project — DoMS, Indian Institute of Technology Madras'],
      ['Student', 'Rohit Gandupalli (Roll No: MS25W052)'],
      ['Faculty Guide', 'Dr. Arun Kumar G, DoMS, Indian Institute of Technology Madras'],
      ['Project / Run Title', res.title],
      ['Generated On', new Date().toISOString()],
      ['Resolved Location', prof.displayName],
      ['Micro-Market Archetype', `${prof.archetypeLabel} (${prof.areaClassification})`],
      ['Data Provenance', `${prof.provenance.sourceLabel} (${prof.provenance.sourceDate}; Confidence: ${prof.provenance.confidence})`],
      [],
      [h('Key Metric'), h('Value')],
      ['Monthly Revenue (₹ Lakh)', fin.monthlyRevenue],
      ['Annual Revenue (₹ Lakh)', fin.annualRevenue],
      ['Contribution Margin (%)', fin.contributionMarginPct],
      ['Annual Operating Surplus / EBITDA (₹ Lakh)', fin.operatingSurplusAnnual],
      ['EBITDA Margin (%)', fin.ebitdaMarginPct],
      ['Monthly Operating Break-Even (₹ Lakh)', fin.monthlyBreakEven ?? 'N/A'],
      ['Monthly Cash Break-Even Incl. EMI + Tax (₹ Lakh)', fin.monthlyCashBreakEven ?? 'N/A'],
      ['Total Project Cost (₹ Lakh)', fin.totalProjectCost],
      ['Promoter Margin (₹ Lakh)', fin.promoterAmount],
      ['Proposed Debt (₹ Lakh)', fin.debtAmount],
      ['Year-1 Indicative PAT (₹ Lakh)', fin.pat],
      ['Year-1 DSCR (x)', fin.dscr ?? 'Self-Funded'],
      ['Simple Payback (Months)', fin.simplePaybackMonths ?? 'N/A'],
      ['Feasibility Score (/100)', scoring.active.total],
      ['Location-Only Score (/100 Excl. Skill)', scoring.locationOnlyNormalized],
      ['Score Band', scoring.band],
      [],
      [h('Executive Verdict'), insights.verdict],
      ...insights.alerts.map((a) => [`[${a.severity.toUpperCase()}] ${a.title}`, a.detail])
    ];

    // Sheet 2: Assumptions & Inputs
    const provLabel = (p) => p === 'a' ? '(a) User Actual/Input' : p === 'c' ? '(c) Locality Benchmark' : p === 'd' ? '(d) Model Estimate' : '(c/d) Model/Benchmark';
    const provMap = inputs.fieldProvenance || {};
    const assumptionRows = [
      [h('Input Parameter'), h('Value'), h('Unit / Category'), h('Provenance')],
      ['Project Title', inputs.projectName, 'Text', '(a) User Input'],
      ['Business Vertical', inputs.businessType, 'Template', '(a) User Selection'],
      ['City / Town', prof.city, 'Location', provMap.city || prof.provenance.sourceType],
      ['State', prof.state, 'Location', prof.provenance.sourceType],
      ['PIN Code', prof.pin, 'Location', prof.provenance.sourceType],
      ['Area Classification', prof.areaClassification, 'Urban / Suburban / Rural', '(a/c)'],
      ['Shop Floor Area', inputs.shopAreaSqft, 'sq. ft.', '(a) User Input'],
      ['Seating Capacity', inputs.seatingCapacity, 'Seats', provLabel(provMap.seatingCapacity)],
      ['Revenue Mode', inputs.revenueMode, 'ticket_covers | pos_run_rate', '(a) User Selection'],
      ['Average Bill', inputs.avgBill, 'INR / customer', provLabel(provMap.avgBill)],
      ['Customers / Day', inputs.customersPerDay, 'Covers / day', provLabel(provMap.customersPerDay)],
      ['Operating Days / Month', inputs.operatingDaysMonth, 'Days', provLabel(provMap.operatingDaysMonth)],
      ['Annual Operating Days', inputs.annualOperatingDays, 'Days / year', '(a/d)'],
      ['Food / Raw Material Ratio', inputs.foodCostPct, '% of Revenue', provLabel(provMap.foodCostPct)],
      ['Card / Aggregator Fee Ratio', inputs.aggregatorPct, '% of Revenue', provLabel(provMap.aggregatorPct)],
      ['18% Non-ITC GST Leakage Enabled', inputs.applyGstLeakage ? 'Yes' : 'No', 'Boolean', '(a) User Toggle'],
      ['Year-1 Demand Ramp-Up Enabled', inputs.applyRampUp ? 'Yes (87.5%)' : 'No (100%)', 'Boolean', '(a) User Toggle'],
      ['Monthly Rent', inputs.rentMonthly, 'INR Lakh / month', provLabel(provMap.rentMonthly)],
      ['Monthly Payroll', inputs.payrollMonthly, 'INR Lakh / month', provLabel(provMap.payrollMonthly)],
      ['Promoter Equity Contribution', inputs.promoterPct, '% of Project Cost', '(a) User Input'],
      ['Interest Rate', inputs.interestRate, '% p.a.', '(a) User / Lender Assumption'],
      ['Loan Tenure', inputs.loanTenureYears, 'Years', '(a) User / Lender Assumption'],
      ['Business Stage', inputs.businessStage, 'greenfield | existing', '(a) User Input'],
      ['Entity Constitution', inputs.entityType, 'Category', '(a) User Input'],
      ['Scheme Category (Voluntary)', inputs.specialCategory, 'Category', '(a) User Input']
    ];

    // Sheet 3: Financial P&L
    const pnlRows = [
      [h('Line Item'), h('Monthly (INR Lakh)'), h('Annual (INR Lakh)'), h('Share / Basis')],
      [tot('Projected Sales / Revenue'), tot(fin.monthlyRevenue), tot(fin.annualRevenue), '100.0%'],
      ['Food / Raw Materials (COGS)', Number((fin.annualFoodCost / 12).toFixed(2)), fin.annualFoodCost, `${fin.foodCostPct}%`],
      ['Card / Aggregator Charges', Number((fin.annualAggCost / 12).toFixed(2)), fin.annualAggCost, `${fin.aggregatorPct}%`],
      [tot('Contribution Margin'), tot(Number((fin.annualContribution / 12).toFixed(2))), tot(fin.annualContribution), `${fin.contributionMarginPct}%`],
      ['Rent (Base)', fin.fixedBreakdownMo.rent, Number((fin.fixedBreakdownMo.rent * 12).toFixed(2)), `${fin.rentToRevenuePct}% (Rent+CAM)`],
      ['Non-ITC 18% GST on Rent', fin.fixedBreakdownMo.nonItcRentGst, Number((fin.fixedBreakdownMo.nonItcRentGst * 12).toFixed(2)), 'Blocked ITC'],
      ['CAM / Building Maintenance', fin.fixedBreakdownMo.cam, Number((fin.fixedBreakdownMo.cam * 12).toFixed(2)), ''],
      ['Staff Payroll', fin.fixedBreakdownMo.payroll, Number((fin.fixedBreakdownMo.payroll * 12).toFixed(2)), `${fin.payrollToRevenuePct}%`],
      ['Electricity', fin.fixedBreakdownMo.electricity, Number((fin.fixedBreakdownMo.electricity * 12).toFixed(2)), ''],
      ['Water', fin.fixedBreakdownMo.water, Number((fin.fixedBreakdownMo.water * 12).toFixed(2)), ''],
      ['Internet / Phone', fin.fixedBreakdownMo.internet, Number((fin.fixedBreakdownMo.internet * 12).toFixed(2)), ''],
      ['Licences, Accounting, POS & Insurance', fin.fixedBreakdownMo.licencesAccPosIns, Number((fin.fixedBreakdownMo.licencesAccPosIns * 12).toFixed(2)), ''],
      ['Repairs & Maintenance', fin.fixedBreakdownMo.repairs, Number((fin.fixedBreakdownMo.repairs * 12).toFixed(2)), ''],
      ['Marketing', fin.fixedBreakdownMo.marketing, Number((fin.fixedBreakdownMo.marketing * 12).toFixed(2)), ''],
      ['Other Administration', fin.fixedBreakdownMo.otherAdmin, Number((fin.fixedBreakdownMo.otherAdmin * 12).toFixed(2)), ''],
      [tot('Total Fixed / Semi-Fixed Costs'), tot(fin.monthlyFixedCost), tot(fin.annualFixedCost), ''],
      [tot('Operating Surplus (EBITDA Proxy)'), tot(fin.operatingSurplusMonthly), tot(fin.operatingSurplusAnnual), `${fin.ebitdaMarginPct}%`],
      ['Depreciation (Straight-Line)', Number((fin.annualDepreciation / 12).toFixed(2)), fin.annualDepreciation, `${inputs.depreciationRate}% of ₹${fin.depreciableBase}L`],
      ['Year-1 Term Loan Interest', Number((fin.year1Interest / 12).toFixed(2)), fin.year1Interest, `${inputs.interestRate}% reducing balance`],
      ['Profit Before Tax (PBT)', Number((fin.pbt / 12).toFixed(2)), fin.pbt, ''],
      ['Tax Provision', Number((fin.taxProvision / 12).toFixed(2)), fin.taxProvision, `${fin.taxRate}%`],
      [tot('Indicative Profit After Tax (PAT)'), tot(Number((fin.pat / 12).toFixed(2))), tot(fin.pat), '']
    ];

    // Sheet 4: Project Cost & Loan Amortization Schedule
    const capexLoanRows = [
      [h('Project Cost Component'), h('Amount (INR Lakh)'), h('Share / Note')],
      ['Fit-Out & Equipment Capex', fin.capex, `Depreciable base: ₹${fin.depreciableBase} L`],
      ['Lease Security Deposit', fin.deposit, `Non-depreciable (~${prof.depositMonths} mos norm)`],
      ['Pre-Operative & Licences', fin.preOp, ''],
      ['Initial Working Capital', fin.workingCap, ''],
      [tot('TOTAL PROJECT COST'), tot(fin.totalProjectCost), `Promoter ₹${fin.promoterAmount} L (${fin.promoterPct}%) | Debt ₹${fin.debtAmount} L`],
      [],
      [h('Loan Year'), h('Opening Balance (₹L)'), h('Annual Interest (₹L)'), h('Principal Repaid (₹L)'), h('Total Debt Service (₹L)'), h('Closing Balance (₹L)')],
      ...fin.loanSchedule.yearly.map((yr) => [yr.year, yr.opening, yr.interest, yr.principal, yr.emiTotal, yr.closing])
    ];

    // Sheet 5: Scenarios & Sensitivity
    const scenarioRows = [
      [h('Scenario'), h('Annual Revenue (₹L)'), h('Annual Operating Surplus (₹L)'), h('Indicative PAT (₹L)'), h('Monthly Break-Even (₹L)'), h('DSCR (x)')],
      ...fin.scenarios.map((s) => {
        const mark = s.label === 'Base Case' ? tot : (v) => v;
        return [
          mark(s.label),
          mark(s.annualRevenue),
          mark(s.operatingSurplusAnnual),
          mark(s.pat),
          mark(s.monthlyBreakEven ?? 'N/A'),
          mark(s.dscr ?? 'N/A')
        ];
      })
    ];

    // Sheet 6: AI Score & Credit Advisory
    const scoreCreditRows = [
      [h('Five-Factor Feasibility Score'), h('Score'), h('Max Weight'), h('Evidence & Rationale')],
      ...scoring.subIndicators.map((s) => [s.factor, s.score, s.max, s.rationale]),
      [tot('TOTAL WEIGHTED SCORE'), tot(scoring.active.total), tot(100), `${scoring.mode} | Location-Only: ${scoring.locationOnlyNormalized}/100`],
      [],
      [h('MSME Scheme / Bank Pathway'), h('Status'), h('Matched Criteria'), h('Unmet / Pending & Advisory Note')],
      ...credit.pathways.map((p) => [
        p.name,
        p.status,
        p.matched.join(' | ') || 'None',
        `${p.unmet.concat(p.missing).join(' | ')} — ${p.note}`
      ]),
      [],
      [h('Pre-Sanction Document Checklist'), h('Category')],
      ...credit.checklist.map((c) => [c.item, c.category])
    ];

    // Sheet 7: Saved History Comparison
    const historyRows = [
      [h('Saved Date'), h('Type'), h('Title'), h('Location'), h('Monthly Rev (₹L)'), h('Annual Surplus (₹L)'), h('Break-Even/Mo (₹L)'), h('Project Cost (₹L)'), h('PAT (₹L)'), h('DSCR (x)'), h('Score (/100)')],
      ...historyList.map((r) => [
        r.createdAt.slice(0, 10),
        r.isReference ? 'Reference Case' : 'User Run',
        r.title,
        r.locationProfile.displayName,
        r.financials.monthlyRevenue,
        r.financials.operatingSurplusAnnual,
        r.financials.monthlyBreakEven ?? 'N/A',
        r.financials.totalProjectCost,
        r.financials.pat,
        r.financials.dscr ?? 'Self-Funded',
        r.scoring.active.total
      ])
    ];

    return buildWorkbookBytes([
      { name: 'Executive_Summary', rows: summaryRows },
      { name: 'Assumptions_Inputs', rows: assumptionRows },
      { name: 'Financial_PnL', rows: pnlRows },
      { name: 'Capex_Loan_Schedule', rows: capexLoanRows },
      { name: 'Scenarios_Sensitivity', rows: scenarioRows },
      { name: 'Score_Credit_Advisory', rows: scoreCreditRows },
      { name: 'Saved_History', rows: historyRows }
    ]);
  }

  global.FeasibXlsx = {
    buildWorkbookBytes,
    exportFeasibilityWorkbook
  };
})(window);
