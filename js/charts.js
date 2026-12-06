/**
 * Accessible Inline SVG Charts (Zero CDN / Offline-Ready)
 */
(function (global) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs = {}, text = null) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    if (text !== null) el.textContent = text;
    return el;
  }

  function renderCostCompositionChart(container, fin) {
    container.replaceChildren();
    const rev = Math.max(0.01, fin.monthlyRevenue);
    const varFoodMo = fin.annualFoodCost / 12;
    const varAggMo = fin.annualAggCost / 12;
    const rentCamMo = fin.fixedBreakdownMo.rent + fin.fixedBreakdownMo.nonItcRentGst + fin.fixedBreakdownMo.cam;
    const payrollMo = fin.fixedBreakdownMo.payroll;
    const otherFixedMo = Math.max(0, fin.monthlyFixedCost - rentCamMo - payrollMo);
    const surplusMo = Math.max(0, fin.operatingSurplusMonthly);

    const segments = [
      { label: 'Food / COGS', val: varFoodMo, color: '#d97706' },
      { label: 'Aggregator / Card', val: varAggMo, color: '#f59e0b' },
      { label: 'Payroll', val: payrollMo, color: '#2563eb' },
      { label: 'Rent + CAM', val: rentCamMo, color: '#7c3aed' },
      { label: 'Utilities & Admin', val: otherFixedMo, color: '#64748b' },
      { label: 'Operating Surplus (EBITDA)', val: surplusMo, color: '#059669' }
    ];

    const total = Math.max(rev, segments.reduce((s, x) => s + x.val, 0));
    const width = 640;
    const height = 165;
    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': `Monthly revenue allocation chart totaling ₹${fin.monthlyRevenue} lakh`
    });
    svg.appendChild(svgEl('title', {}, `Monthly Revenue Allocation (₹${fin.monthlyRevenue} L/mo)`));

    // Stacked bar
    const barX = 16;
    const barY = 24;
    const barW = width - 32;
    const barH = 34;

    svg.appendChild(svgEl('rect', {
      x: barX, y: barY, width: barW, height: barH, rx: 6,
      fill: '#e2e8f0'
    }));

    let cursor = barX;
    for (const seg of segments) {
      const segW = Math.max(0, (seg.val / total) * barW);
      if (segW > 0.5) {
        svg.appendChild(svgEl('rect', {
          x: cursor, y: barY, width: segW, height: barH,
          fill: seg.color
        }));
        if (segW > 38) {
          const pct = Math.round((seg.val / total) * 100);
          svg.appendChild(svgEl('text', {
            x: cursor + segW / 2,
            y: barY + 21,
            'text-anchor': 'middle',
            fill: '#ffffff',
            'font-size': '11',
            'font-weight': '600'
          }, `${pct}%`));
        }
        cursor += segW;
      }
    }

    // Legend grid (2 columns x 3 rows)
    segments.forEach((seg, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const lx = 16 + col * 308;
      const ly = 82 + row * 26;
      svg.appendChild(svgEl('rect', { x: lx, y: ly - 10, width: 12, height: 12, rx: 3, fill: seg.color }));
      svg.appendChild(svgEl('text', {
        x: lx + 18, y: ly, fill: 'currentColor', 'font-size': '12'
      }, `${seg.label}: ₹${seg.val.toFixed(2)} L (${((seg.val / rev) * 100).toFixed(1)}%)`));
    });

    container.appendChild(svg);
  }

  function renderBreakEvenChart(container, fin) {
    container.replaceChildren();
    const width = 640;
    const height = 240;
    const pad = { top: 20, right: 24, bottom: 38, left: 56 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxRev = Math.max(
      fin.monthlyRevenue * 1.35,
      (fin.monthlyBreakEven || 0) * 1.3,
      (fin.monthlyCashBreakEven || 0) * 1.2,
      10
    );
    const varRatio = (fin.foodCostPct + fin.aggregatorPct) / 100;
    const maxCost = fin.monthlyFixedCost + maxRev * varRatio;
    const maxY = Math.max(maxRev, maxCost) * 1.05;

    const toX = (rev) => pad.left + (rev / maxRev) * plotW;
    const toY = (amt) => pad.top + plotH - (amt / maxY) * plotH;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': `Break-even chart: operating break-even at ₹${fin.monthlyBreakEven ?? 'N/A'} lakh versus projected ₹${fin.monthlyRevenue} lakh monthly revenue`
    });
    svg.appendChild(svgEl('title', {}, 'Monthly Break-Even Revenue vs Cost Curve'));

    // Gridlines
    for (let i = 0; i <= 4; i++) {
      const yVal = (maxY / 4) * i;
      const y = toY(yVal);
      svg.appendChild(svgEl('line', {
        x1: pad.left, y1: y, x2: width - pad.right, y2: y,
        stroke: '#cbd5e1', 'stroke-dasharray': i === 0 ? '' : '3 3', 'stroke-width': 1
      }));
      svg.appendChild(svgEl('text', {
        x: pad.left - 8, y: y + 4, 'text-anchor': 'end', fill: '#64748b', 'font-size': '11'
      }, `₹${yVal.toFixed(0)}L`));
    }

    // X axis labels
    for (let i = 0; i <= 4; i++) {
      const xVal = (maxRev / 4) * i;
      const x = toX(xVal);
      svg.appendChild(svgEl('text', {
        x, y: height - 14, 'text-anchor': 'middle', fill: '#64748b', 'font-size': '11'
      }, `₹${xVal.toFixed(1)}L`));
    }

    // Fixed cost baseline
    svg.appendChild(svgEl('line', {
      x1: toX(0), y1: toY(fin.monthlyFixedCost),
      x2: toX(maxRev), y2: toY(fin.monthlyFixedCost),
      stroke: '#94a3b8', 'stroke-dasharray': '5 4', 'stroke-width': 1.5
    }));

    // Total cost line
    svg.appendChild(svgEl('line', {
      x1: toX(0), y1: toY(fin.monthlyFixedCost),
      x2: toX(maxRev), y2: toY(fin.monthlyFixedCost + maxRev * varRatio),
      stroke: '#dc2626', 'stroke-width': 2.5
    }));

    // Revenue line
    svg.appendChild(svgEl('line', {
      x1: toX(0), y1: toY(0),
      x2: toX(maxRev), y2: toY(maxRev),
      stroke: '#059669', 'stroke-width': 2.5
    }));

    // Operating break-even marker
    if (fin.monthlyBreakEven !== null && fin.monthlyBreakEven <= maxRev) {
      const bx = toX(fin.monthlyBreakEven);
      const by = toY(fin.monthlyBreakEven);
      svg.appendChild(svgEl('line', {
        x1: bx, y1: pad.top, x2: bx, y2: pad.top + plotH,
        stroke: '#d97706', 'stroke-dasharray': '4 3', 'stroke-width': 1.5
      }));
      svg.appendChild(svgEl('circle', { cx: bx, cy: by, r: 5, fill: '#d97706', stroke: '#fff', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('text', {
        x: Math.min(bx + 6, width - 130), y: pad.top + 14,
        fill: '#b45309', 'font-size': '11', 'font-weight': '600'
      }, `Op BE: ₹${fin.monthlyBreakEven}L`));
    }

    // Projected sales marker
    const px = toX(fin.monthlyRevenue);
    const py = toY(fin.monthlyRevenue);
    svg.appendChild(svgEl('line', {
      x1: px, y1: pad.top, x2: px, y2: pad.top + plotH,
      stroke: '#2563eb', 'stroke-dasharray': '4 3', 'stroke-width': 1.5
    }));
    svg.appendChild(svgEl('circle', { cx: px, cy: py, r: 5, fill: '#2563eb', stroke: '#fff', 'stroke-width': 1.5 }));
    svg.appendChild(svgEl('text', {
      x: Math.max(pad.left + 8, Math.min(px - 6, width - 120)),
      y: pad.top + 30,
      'text-anchor': px > width * 0.72 ? 'end' : 'start',
      fill: '#1d4ed8', 'font-size': '11', 'font-weight': '600'
    }, `Projected: ₹${fin.monthlyRevenue}L`));

    // Mini legend top-left
    svg.appendChild(svgEl('line', { x1: pad.left + 8, y1: 10, x2: pad.left + 26, y2: 10, stroke: '#059669', 'stroke-width': 2.5 }));
    svg.appendChild(svgEl('text', { x: pad.left + 32, y: 14, fill: 'currentColor', 'font-size': '11' }, 'Revenue'));
    svg.appendChild(svgEl('line', { x1: pad.left + 94, y1: 10, x2: pad.left + 112, y2: 10, stroke: '#dc2626', 'stroke-width': 2.5 }));
    svg.appendChild(svgEl('text', { x: pad.left + 118, y: 14, fill: 'currentColor', 'font-size': '11' }, 'Total Operating Cost'));

    container.appendChild(svg);
  }

  function renderScenarioChart(container, fin) {
    container.replaceChildren();
    const scenarios = fin.scenarios;
    const width = 640;
    const rowH = 30;
    const pad = { top: 20, right: 64, bottom: 20, left: 218 };
    const height = pad.top + pad.bottom + scenarios.length * rowH;
    const plotW = width - pad.left - pad.right;

    const vals = scenarios.flatMap((s) => [s.operatingSurplusAnnual, s.pat]);
    const minVal = Math.min(0, ...vals);
    const maxVal = Math.max(10, ...vals);
    const span = maxVal - minVal || 1;
    const zeroX = pad.left + ((0 - minVal) / span) * plotW;
    const scaleX = (v) => pad.left + ((v - minVal) / span) * plotW;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': 'Sensitivity chart comparing annual operating surplus across 8 stress scenarios'
    });
    svg.appendChild(svgEl('title', {}, 'Annual Operating Surplus Sensitivity (₹ Lakh)'));

    svg.appendChild(svgEl('line', {
      x1: zeroX, y1: pad.top - 6, x2: zeroX, y2: height - pad.bottom + 4,
      stroke: '#64748b', 'stroke-width': 1
    }));

    scenarios.forEach((s, i) => {
      const y = pad.top + i * rowH;
      const isBase = s.label === 'Base Case';
      svg.appendChild(svgEl('text', {
        x: pad.left - 8, y: y + 16,
        'text-anchor': 'end',
        fill: isBase ? '#0f172a' : '#475569',
        'font-size': '11',
        'font-weight': isBase ? '700' : '400'
      }, s.label));

      const val = s.operatingSurplusAnnual;
      const barX = val >= 0 ? zeroX : scaleX(val);
      const barW = Math.max(2, Math.abs(scaleX(val) - zeroX));
      svg.appendChild(svgEl('rect', {
        x: barX, y: y + 5, width: barW, height: 16, rx: 3,
        fill: val < 0 ? '#dc2626' : isBase ? '#2563eb' : '#0ea5e9'
      }));

      svg.appendChild(svgEl('text', {
        x: val >= 0 ? barX + barW + 6 : barX - 6,
        y: y + 17,
        'text-anchor': val >= 0 ? 'start' : 'end',
        fill: 'currentColor',
        'font-size': '11',
        'font-weight': isBase ? '700' : '500'
      }, `₹${val.toFixed(1)}L`));
    });

    container.appendChild(svg);
  }

  function renderComparisonChart(container, runA, runB) {
    container.replaceChildren();
    const factors = [
      { key: 'demand', label: 'Demand (30)', max: 30 },
      { key: 'competition', label: 'Competition (25)', max: 25 },
      { key: 'financial', label: 'Financial (20)', max: 20 },
      { key: 'skill', label: 'Skill Match (15)', max: 15 },
      { key: 'risk', label: 'Risk (10)', max: 10 },
      { key: 'total', label: 'TOTAL (100)', max: 100 }
    ];

    const width = 640;
    const rowH = 38;
    const pad = { top: 30, right: 48, bottom: 16, left: 132 };
    const height = pad.top + pad.bottom + factors.length * rowH;
    const plotW = width - pad.left - pad.right;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': `Score comparison between ${runA.title} and ${runB.title}`
    });
    svg.appendChild(svgEl('title', {}, 'Side-by-Side 5-Factor Score Comparison'));

    // Legend
    svg.appendChild(svgEl('rect', { x: pad.left, y: 6, width: 12, height: 12, rx: 2, fill: '#2563eb' }));
    svg.appendChild(svgEl('text', { x: pad.left + 17, y: 16, fill: 'currentColor', 'font-size': '11', 'font-weight': '600' }, runA.title.slice(0, 32)));
    svg.appendChild(svgEl('rect', { x: pad.left + 250, y: 6, width: 12, height: 12, rx: 2, fill: '#059669' }));
    svg.appendChild(svgEl('text', { x: pad.left + 267, y: 16, fill: 'currentColor', 'font-size': '11', 'font-weight': '600' }, runB.title.slice(0, 32)));

    factors.forEach((f, idx) => {
      const y = pad.top + idx * rowH;
      const valA = runA.scoring.active[f.key];
      const valB = runB.scoring.active[f.key];
      const pctA = (valA / f.max) * plotW;
      const pctB = (valB / f.max) * plotW;

      svg.appendChild(svgEl('text', {
        x: pad.left - 8, y: y + 18, 'text-anchor': 'end',
        fill: 'currentColor', 'font-size': '11', 'font-weight': f.key === 'total' ? '700' : '500'
      }, f.label));

      // Background track
      svg.appendChild(svgEl('rect', { x: pad.left, y: y + 2, width: plotW, height: 24, rx: 4, fill: '#f1f5f9' }));
      svg.appendChild(svgEl('rect', { x: pad.left, y: y + 3, width: Math.max(2, pctA), height: 10, rx: 2, fill: '#2563eb' }));
      svg.appendChild(svgEl('rect', { x: pad.left, y: y + 15, width: Math.max(2, pctB), height: 10, rx: 2, fill: '#059669' }));

      svg.appendChild(svgEl('text', {
        x: pad.left + plotW + 6, y: y + 12, fill: '#1d4ed8', 'font-size': '10', 'font-weight': '600'
      }, `${valA}/${f.max}`));
      svg.appendChild(svgEl('text', {
        x: pad.left + plotW + 6, y: y + 24, fill: '#047857', 'font-size': '10', 'font-weight': '600'
      }, `${valB}/${f.max}`));
    });

    container.appendChild(svg);
  }

  global.FeasibCharts = {
    renderCostCompositionChart,
    renderBreakEvenChart,
    renderScenarioChart,
    renderComparisonChart
  };
})(window);
