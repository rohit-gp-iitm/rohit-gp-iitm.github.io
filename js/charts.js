/**
 * Accessible Inline SVG Charts & Factor Gauges (Zero CDN / Offline-Ready)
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
      { label: 'Staff Payroll', val: payrollMo, color: '#2563eb' },
      { label: 'Rent + CAM', val: rentCamMo, color: '#7c3aed' },
      { label: 'Utilities & Admin', val: otherFixedMo, color: '#64748b' },
      { label: 'Operating Surplus (EBITDA)', val: surplusMo, color: '#059669' }
    ];

    const total = Math.max(rev, segments.reduce((s, x) => s + x.val, 0));
    const width = 560;
    const height = 56;
    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': `Monthly revenue allocation chart totaling ₹${fin.monthlyRevenue} lakh`
    });
    svg.appendChild(svgEl('title', {}, `Monthly Revenue Allocation (₹${fin.monthlyRevenue} L/mo)`));

    const barX = 2;
    const barY = 8;
    const barW = width - 4;
    const barH = 40;

    svg.appendChild(svgEl('rect', {
      x: barX, y: barY, width: barW, height: barH, rx: 8,
      fill: 'var(--surface-alt)'
    }));

    let cursor = barX;
    segments.forEach((seg, i) => {
      const segW = Math.max(0, (seg.val / total) * barW);
      if (segW > 0.5) {
        svg.appendChild(svgEl('rect', {
          x: cursor, y: barY, width: segW, height: barH,
          rx: i === 0 || i === segments.length - 1 ? 4 : 0,
          fill: seg.color
        }));
        if (segW > 38) {
          const pct = Math.round((seg.val / total) * 100);
          svg.appendChild(svgEl('text', {
            x: cursor + segW / 2,
            y: barY + 25,
            'text-anchor': 'middle',
            fill: '#ffffff',
            'font-size': '13',
            'font-weight': '700'
          }, `${pct}%`));
        }
        cursor += segW;
      }
    });

    container.appendChild(svg);

    // Accessible responsive HTML legend stays native readable text on 320px+ mobile viewports
    const legend = document.createElement('ul');
    legend.className = 'chart-legend-grid';
    for (const seg of segments) {
      const li = document.createElement('li');
      const swatch = document.createElement('span');
      swatch.className = 'legend-swatch';
      swatch.style.backgroundColor = seg.color;
      swatch.setAttribute('aria-hidden', 'true');
      const txt = document.createElement('span');
      txt.textContent = `${seg.label}: ₹${seg.val.toFixed(2)} L (${((seg.val / rev) * 100).toFixed(1)}%)`;
      li.append(swatch, txt);
      legend.appendChild(li);
    }
    container.appendChild(legend);
  }

  function renderBreakEvenChart(container, fin) {
    container.replaceChildren();
    const width = 640;
    const height = 248;
    const pad = { top: 24, right: 24, bottom: 38, left: 56 };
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
    const maxY = Math.max(maxRev, maxCost) * 1.06;

    const toX = (rev) => pad.left + (rev / maxRev) * plotW;
    const toY = (amt) => pad.top + plotH - (amt / maxY) * plotH;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': `Break-even chart: operating break-even at ₹${fin.monthlyBreakEven ?? 'N/A'} lakh, cash break-even at ₹${fin.monthlyCashBreakEven ?? 'N/A'} lakh, versus projected ₹${fin.monthlyRevenue} lakh monthly revenue`
    });
    svg.appendChild(svgEl('title', {}, 'Monthly Break-Even Revenue vs Cost Curve'));

    for (let i = 0; i <= 4; i++) {
      const yVal = (maxY / 4) * i;
      const y = toY(yVal);
      svg.appendChild(svgEl('line', {
        x1: pad.left, y1: y, x2: width - pad.right, y2: y,
        stroke: 'var(--border)', 'stroke-dasharray': i === 0 ? '' : '3 3', 'stroke-width': 1
      }));
      svg.appendChild(svgEl('text', {
        x: pad.left - 8, y: y + 4, 'text-anchor': 'end', fill: 'var(--text-muted)', 'font-size': '11'
      }, `₹${yVal.toFixed(0)}L`));
    }

    for (let i = 0; i <= 4; i++) {
      const xVal = (maxRev / 4) * i;
      const x = toX(xVal);
      svg.appendChild(svgEl('text', {
        x, y: height - 14, 'text-anchor': 'middle', fill: 'var(--text-muted)', 'font-size': '11'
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
        x: Math.min(bx + 6, width - 135), y: pad.top + 14,
        fill: '#d97706', 'font-size': '11', 'font-weight': '700'
      }, `Op BE: ₹${fin.monthlyBreakEven}L`));
    }

    // Cash break-even marker
    if (fin.monthlyCashBreakEven !== null && fin.monthlyCashBreakEven <= maxRev && Math.abs(fin.monthlyCashBreakEven - (fin.monthlyBreakEven || 0)) > 0.3) {
      const cx = toX(fin.monthlyCashBreakEven);
      svg.appendChild(svgEl('line', {
        x1: cx, y1: pad.top, x2: cx, y2: pad.top + plotH,
        stroke: '#7c3aed', 'stroke-dasharray': '2 3', 'stroke-width': 1.5
      }));
      svg.appendChild(svgEl('text', {
        x: Math.min(cx + 6, width - 135), y: pad.top + 28,
        fill: '#7c3aed', 'font-size': '10.5', 'font-weight': '600'
      }, `Cash BE: ₹${fin.monthlyCashBreakEven}L`));
    }

    // Projected sales marker
    const px = toX(fin.monthlyRevenue);
    const py = toY(fin.monthlyRevenue);
    svg.appendChild(svgEl('line', {
      x1: px, y1: pad.top, x2: px, y2: pad.top + plotH,
      stroke: '#2563eb', 'stroke-dasharray': '4 3', 'stroke-width': 1.5
    }));
    svg.appendChild(svgEl('circle', { cx: px, cy: py, r: 5.5, fill: '#2563eb', stroke: '#fff', 'stroke-width': 1.5 }));
    svg.appendChild(svgEl('text', {
      x: Math.max(pad.left + 8, Math.min(px - 6, width - 125)),
      y: pad.top + 44,
      'text-anchor': px > width * 0.68 ? 'end' : 'start',
      fill: '#2563eb', 'font-size': '11', 'font-weight': '700'
    }, `Projected: ₹${fin.monthlyRevenue}L`));

    // Mini legend
    svg.appendChild(svgEl('line', { x1: pad.left + 4, y1: 10, x2: pad.left + 22, y2: 10, stroke: '#059669', 'stroke-width': 2.5 }));
    svg.appendChild(svgEl('text', { x: pad.left + 28, y: 14, fill: 'currentColor', 'font-size': '11' }, 'Monthly Revenue'));
    svg.appendChild(svgEl('line', { x1: pad.left + 132, y1: 10, x2: pad.left + 150, y2: 10, stroke: '#dc2626', 'stroke-width': 2.5 }));
    svg.appendChild(svgEl('text', { x: pad.left + 156, y: 14, fill: 'currentColor', 'font-size': '11' }, 'Total Operating Cost'));

    container.appendChild(svg);
  }

  function renderScenarioChart(container, fin) {
    container.replaceChildren();
    const scenarios = fin.scenarios;
    const width = 560;
    const rowH = 32;
    const pad = { top: 16, right: 64, bottom: 16, left: 205 };
    const height = pad.top + pad.bottom + scenarios.length * rowH;
    const plotW = width - pad.left - pad.right;

    const vals = scenarios.map((s) => s.operatingSurplusAnnual);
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
      x1: zeroX, y1: pad.top - 4, x2: zeroX, y2: height - pad.bottom + 4,
      stroke: 'var(--text-muted)', 'stroke-width': 1
    }));

    const shortLabel = (lbl) => lbl
      .replace('Combined Stress (-15% Rev, +15% Rent, +3pp Food)', 'Combined Stress (-15%R/+15%Rent)')
      .replace('Conservative (-15% Rev, +3pp Food)', 'Conservative (-15%R, +3ppF)');

    scenarios.forEach((s, i) => {
      const y = pad.top + i * rowH;
      const isBase = s.label === 'Base Case';
      svg.appendChild(svgEl('text', {
        x: pad.left - 8, y: y + 17,
        'text-anchor': 'end',
        fill: isBase ? 'currentColor' : 'var(--text-muted)',
        'font-size': '11.5',
        'font-weight': isBase ? '700' : '500'
      }, shortLabel(s.label)));

      const val = s.operatingSurplusAnnual;
      const barX = val >= 0 ? zeroX : scaleX(val);
      const barW = Math.max(3, Math.abs(scaleX(val) - zeroX));
      svg.appendChild(svgEl('rect', {
        x: barX, y: y + 5, width: barW, height: 17, rx: 3,
        fill: val < 0 ? '#dc2626' : isBase ? '#2563eb' : '#0ea5e9'
      }));

      svg.appendChild(svgEl('text', {
        x: val >= 0 ? barX + barW + 6 : barX - 6,
        y: y + 18,
        'text-anchor': val >= 0 ? 'start' : 'end',
        fill: 'currentColor',
        'font-size': '11.5',
        'font-weight': isBase ? '700' : '600'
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
    const pad = { top: 32, right: 54, bottom: 16, left: 132 };
    const height = pad.top + pad.bottom + factors.length * rowH;
    const plotW = width - pad.left - pad.right;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': `Score comparison between ${runA.title} and ${runB.title}`
    });
    svg.appendChild(svgEl('title', {}, 'Side-by-Side 5-Factor Score Comparison'));

    svg.appendChild(svgEl('rect', { x: pad.left, y: 6, width: 12, height: 12, rx: 2, fill: '#2563eb' }));
    svg.appendChild(svgEl('text', { x: pad.left + 17, y: 16, fill: 'currentColor', 'font-size': '11', 'font-weight': '600' }, runA.title.slice(0, 30)));
    svg.appendChild(svgEl('rect', { x: pad.left + 250, y: 6, width: 12, height: 12, rx: 2, fill: '#059669' }));
    svg.appendChild(svgEl('text', { x: pad.left + 267, y: 16, fill: 'currentColor', 'font-size': '11', 'font-weight': '600' }, runB.title.slice(0, 30)));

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

      svg.appendChild(svgEl('rect', { x: pad.left, y: y + 2, width: plotW, height: 24, rx: 4, fill: 'var(--surface-alt)' }));
      svg.appendChild(svgEl('rect', { x: pad.left, y: y + 3, width: Math.max(2, pctA), height: 10, rx: 2, fill: '#2563eb' }));
      svg.appendChild(svgEl('rect', { x: pad.left, y: y + 15, width: Math.max(2, pctB), height: 10, rx: 2, fill: '#059669' }));

      svg.appendChild(svgEl('text', {
        x: pad.left + plotW + 6, y: y + 12, fill: '#2563eb', 'font-size': '10.5', 'font-weight': '700'
      }, `${valA}/${f.max}`));
      svg.appendChild(svgEl('text', {
        x: pad.left + plotW + 6, y: y + 24, fill: '#059669', 'font-size': '10.5', 'font-weight': '700'
      }, `${valB}/${f.max}`));
    });

    container.appendChild(svg);
  }

  function renderFactorBars(container, scoring) {
    container.replaceChildren();
    const list = document.createElement('div');
    list.className = 'factor-bars-list';

    for (const sub of scoring.subIndicators) {
      const pct = Math.round((sub.score / sub.max) * 100);
      const row = document.createElement('div');
      row.className = 'factor-bar-item';

      const head = document.createElement('div');
      head.className = 'factor-bar-head';
      const label = document.createElement('span');
      label.textContent = sub.factor;
      const val = document.createElement('strong');
      val.textContent = `${sub.score} / ${sub.max} (${pct}%)`;
      head.append(label, val);

      const track = document.createElement('div');
      track.className = 'factor-bar-track';
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-label', sub.factor);
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', String(sub.max));
      track.setAttribute('aria-valuenow', String(sub.score));

      const fill = document.createElement('div');
      fill.className = 'factor-bar-fill';
      fill.style.inlineSize = `${pct}%`;
      track.appendChild(fill);

      row.append(head, track);
      list.appendChild(row);
    }
    container.appendChild(list);
  }

  global.FeasibCharts = {
    renderCostCompositionChart,
    renderBreakEvenChart,
    renderScenarioChart,
    renderComparisonChart,
    renderFactorBars
  };
})(window);
