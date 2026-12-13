(function (root) {
  'use strict';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showTooltip(evt, htmlContent) {
    var tip = document.getElementById('chartTooltip');
    if (!tip) return;
    tip.innerHTML = htmlContent;
    tip.classList.add('visible');
    tip.setAttribute('aria-hidden', 'false');
    moveTooltip(evt);
  }

  function moveTooltip(evt) {
    var tip = document.getElementById('chartTooltip');
    if (!tip) return;
    var x = evt.clientX + 14;
    var y = evt.clientY + 14;
    if (x + 270 > window.innerWidth) x = Math.max(8, evt.clientX - 260);
    if (y + 110 > window.innerHeight) y = Math.max(8, evt.clientY - 100);
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
  }

  function hideTooltip() {
    var tip = document.getElementById('chartTooltip');
    if (!tip) return;
    tip.classList.remove('visible');
    tip.setAttribute('aria-hidden', 'true');
  }

  function svgOpen(W, H, label) {
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" dir="ltr" style="min-width:' + W + 'px;width:100%;height:auto;display:block;direction:ltr;unicode-bidi:isolate;" role="img" aria-label="' + esc(label) + '">';
  }

  /**
   * 1. Gradient Value Realization Waterfall Bridge
   */
  function renderWaterfall(container, model, lang) {
    var labels = root.VROI18n.t(lang, 'wfLabels');
    var steps = model.waterfall;
    var targetTotal = Math.max(1, model.kpis.targetTotalM || 186.5);
    var maxVal = Math.max(10, targetTotal * 1.15);

    var W = 680, H = 310, padL = 50, padR = 20, padT = 34, padB = 64;
    var chartW = W - padL - padR, chartH = H - padT - padB;
    var stepW = chartW / steps.length, barW = Math.min(58, stepW * 0.62);
    function yPos(v) { return padT + chartH - (Math.max(0, v) / maxVal) * chartH; }

    var svg = [svgOpen(W, H, 'Value Realization Waterfall')];
    svg.push('<defs>' +
      '<linearGradient id="wfGradNavy" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1E40AF"/><stop offset="100%" stop-color="#0B2545"/></linearGradient>' +
      '<linearGradient id="wfGradRed" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#EF4444"/><stop offset="100%" stop-color="#991B1B"/></linearGradient>' +
      '<linearGradient id="wfGradBlue" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3B82F6"/><stop offset="100%" stop-color="#1D4ED8"/></linearGradient>' +
      '<linearGradient id="wfGradTeal" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10B981"/><stop offset="100%" stop-color="#0D6E5B"/></linearGradient>' +
    '</defs>');

    for (var g = 0; g <= 4; g++) {
      var gv = (maxVal / 4) * g;
      var gy = yPos(gv);
      svg.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--s-border)" stroke-dasharray="3,3"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="12" fill="var(--s-muted)">' + Math.round(gv) + '</text>');
    }

    steps.forEach(function (st, idx) {
      var cx = padL + idx * stepW + stepW / 2;
      var x = cx - barW / 2;
      var topY = yPos(Math.max(st.start, st.end));
      var botY = yPos(Math.min(st.start, st.end));
      var h = Math.max(4, botY - topY);

      var fill = 'url(#wfGradNavy)', tc = 'var(--s-ink)';
      if (st.type === 'delta') { fill = 'url(#wfGradRed)'; tc = 'var(--s-danger)'; }
      else if (st.type === 'subtotal') { fill = 'url(#wfGradBlue)'; tc = 'var(--s-brand)'; }
      else if (st.type === 'final') { fill = 'url(#wfGradTeal)'; tc = 'var(--s-accent)'; }

      if (idx > 0) {
        var prev = steps[idx - 1];
        var cy = yPos(prev.type === 'delta' ? prev.start : prev.end);
        var prevX = padL + (idx - 1) * stepW + stepW / 2 + barW / 2;
        svg.push('<line x1="' + prevX.toFixed(1) + '" y1="' + cy.toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + cy.toFixed(1) + '" stroke="var(--s-border-strong)" stroke-dasharray="3,2"/>');
      }

      var pct = Math.round((Math.abs(st.value) / targetTotal) * 100);
      var lbl = labels[st.key] || st.key;
      svg.push('<g class="wf-group" tabindex="0" data-label="' + esc(lbl) + '" data-val="' + st.value.toFixed(1) + '" data-pct="' + pct + '" style="cursor:pointer;">');
      svg.push('<rect class="wf-bar" x="' + x.toFixed(1) + '" y="' + topY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="5" fill="' + fill + '"/>');
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (topY - 8).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="' + tc + '">' + st.value.toFixed(1) + 'M</text>');

      var words = lbl.split(' ');
      var line1 = words.slice(0, Math.ceil(words.length / 2)).join(' ');
      var line2 = words.slice(Math.ceil(words.length / 2)).join(' ');
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (H - 36) + '" text-anchor="middle" font-size="12" font-weight="600" fill="var(--s-muted)">' + esc(line1) + '</text>');
      if (line2) svg.push('<text x="' + cx.toFixed(1) + '" y="' + (H - 18) + '" text-anchor="middle" font-size="12" font-weight="600" fill="var(--s-muted)">' + esc(line2) + '</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.wf-group').forEach(function (el) {
      el.addEventListener('mouseenter', function (ev) {
        showTooltip(ev, '<strong>' + esc(el.getAttribute('data-label')) + '</strong><br>SAR ' + esc(el.getAttribute('data-val')) + 'M (' + esc(el.getAttribute('data-pct')) + '%)');
      });
      el.addEventListener('mousemove', moveTooltip);
      el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 2. Monthly Cumulative L4 vs. L5 Realization Trajectory (Area Spline Chart)
   */
  function renderTrajectory(container, model, horizonMonths) {
    var hM = horizonMonths || 12;
    var k = model.kpis;
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].slice(12 - hM);
    var weightsL4 = [0.12, 0.21, 0.30, 0.38, 0.47, 0.56, 0.65, 0.74, 0.82, 0.89, 0.95, 1.0].slice(12 - hM);
    var weightsL5 = [0.06, 0.11, 0.17, 0.23, 0.31, 0.40, 0.50, 0.60, 0.71, 0.81, 0.91, 1.0].slice(12 - hM);

    var ptsL4 = months.map(function (m, i) { return { m: m, v: +(k.l4TotalM * weightsL4[i]).toFixed(1) }; });
    var ptsL5 = months.map(function (m, i) { return { m: m, v: +(k.l5TotalM * weightsL5[i]).toFixed(1) }; });

    var W = 560, H = 310, padL = 46, padR = 72, padT = 30, padB = 46;
    var cw = W - padL - padR, ch = H - padT - padB;
    var maxV = Math.max(20, Math.max(k.l4TotalM, k.l5TotalM) * 1.18);
    function xp(i) { return padL + (months.length > 1 ? (i / (months.length - 1)) * cw : cw / 2); }
    function yp(v) { return padT + ch - (v / maxV) * ch; }

    var svg = [svgOpen(W, H, 'L4 vs L5 Realization Trajectory')];
    svg.push('<defs>' +
      '<linearGradient id="areaBlue" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2563EB" stop-opacity="0.32"/><stop offset="100%" stop-color="#2563EB" stop-opacity="0.02"/></linearGradient>' +
      '<linearGradient id="areaTeal" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10B981" stop-opacity="0.36"/><stop offset="100%" stop-color="#10B981" stop-opacity="0.04"/></linearGradient>' +
    '</defs>');

    for (var g = 0; g <= 4; g++) {
      var gv = (maxV / 4) * g;
      var gy = yp(gv);
      svg.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--s-border)" stroke-dasharray="3,3"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="12" fill="var(--s-muted)">' + Math.round(gv) + '</text>');
    }

    function linePath(arr) {
      return arr.map(function (p, i) { return (i === 0 ? 'M' : 'L') + xp(i).toFixed(1) + ',' + yp(p.v).toFixed(1); }).join(' ');
    }
    var pL4 = linePath(ptsL4), pL5 = linePath(ptsL5);
    var areaL4 = pL4 + ' L' + xp(ptsL4.length - 1).toFixed(1) + ',' + (padT + ch) + ' L' + xp(0).toFixed(1) + ',' + (padT + ch) + ' Z';
    var areaL5 = pL5 + ' L' + xp(ptsL5.length - 1).toFixed(1) + ',' + (padT + ch) + ' L' + xp(0).toFixed(1) + ',' + (padT + ch) + ' Z';

    svg.push('<path d="' + areaL4 + '" fill="url(#areaBlue)"/>');
    svg.push('<path d="' + areaL5 + '" fill="url(#areaTeal)"/>');
    svg.push('<path d="' + pL4 + '" fill="none" stroke="#2563EB" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>');
    svg.push('<path d="' + pL5 + '" fill="none" stroke="#10B981" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>');

    months.forEach(function (m, i) {
      var x = xp(i), y4 = yp(ptsL4[i].v), y5 = yp(ptsL5[i].v);
      if (i % Math.ceil(months.length / 6) === 0 || i === months.length - 1) {
        svg.push('<text x="' + x.toFixed(1) + '" y="' + (H - 16) + '" text-anchor="middle" font-size="12" fill="var(--s-muted)">' + m + '</text>');
      }
      svg.push('<circle class="traj-pt" cx="' + x.toFixed(1) + '" cy="' + y4.toFixed(1) + '" r="4.5" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.5" data-m="' + m + '" data-l4="' + ptsL4[i].v + '" data-l5="' + ptsL5[i].v + '" style="cursor:pointer;"/>');
      svg.push('<circle class="traj-pt" cx="' + x.toFixed(1) + '" cy="' + y5.toFixed(1) + '" r="4.5" fill="#10B981" stroke="#FFFFFF" stroke-width="1.5" data-m="' + m + '" data-l4="' + ptsL4[i].v + '" data-l5="' + ptsL5[i].v + '" style="cursor:pointer;"/>');
    });

    // Right-axis TradingView endpoint pills
    var end4Y = yp(k.l4TotalM), end5Y = yp(k.l5TotalM);
    svg.push('<rect x="' + (W - padR + 6) + '" y="' + (end4Y - 12).toFixed(1) + '" width="62" height="24" rx="12" fill="#1D4ED8"/>');
    svg.push('<text x="' + (W - padR + 37) + '" y="' + (end4Y + 4).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">' + k.l4TotalM.toFixed(1) + 'M</text>');
    svg.push('<rect x="' + (W - padR + 6) + '" y="' + (end5Y - 12).toFixed(1) + '" width="62" height="24" rx="12" fill="#0D6E5B"/>');
    svg.push('<text x="' + (W - padR + 37) + '" y="' + (end5Y + 4).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">' + k.l5TotalM.toFixed(1) + 'M</text>');

    // Legend
    svg.push('<circle cx="' + (padL + 10) + '" cy="14" r="5" fill="#2563EB"/><text x="' + (padL + 20) + '" y="18" font-size="12" font-weight="600" fill="var(--s-ink)">L4 Run-Rate</text>');
    svg.push('<circle cx="' + (padL + 118) + '" cy="14" r="5" fill="#10B981"/><text x="' + (padL + 128) + '" y="18" font-size="12" font-weight="600" fill="var(--s-ink)">L5 Audited</text>');
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.traj-pt').forEach(function (el) {
      el.addEventListener('mouseenter', function (ev) {
        showTooltip(ev, '<strong>' + esc(el.getAttribute('data-m')) + ' 2026</strong><br>L4 Run-Rate: SAR ' + esc(el.getAttribute('data-l4')) + 'M<br>L5 Audited: SAR ' + esc(el.getAttribute('data-l5')) + 'M');
      });
      el.addEventListener('mousemove', moveTooltip);
      el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 3. Strategic Pillar Share Radial Donut Ring
   */
  function renderPillarDonut(container, model, lang) {
    var pillars = model.pillars || [];
    var total = Math.max(0.1, pillars.reduce(function (s, p) { return s + p.targetM; }, 0));
    var colors = ['#0D6E5B', '#1D4ED8', '#0F766E', '#92400E'];
    var W = 540, H = 290, cx = 135, cy = 145, R = 96, rIn = 58;
    var svg = [svgOpen(W, H, 'Strategic Pillar Share Ring')];

    var startAng = -Math.PI / 2;
    pillars.forEach(function (p, idx) {
      var share = p.targetM / total;
      var sweep = Math.max(0.04, share * Math.PI * 2);
      var endAng = startAng + sweep;
      var x1 = cx + R * Math.cos(startAng), y1 = cy + R * Math.sin(startAng);
      var x2 = cx + R * Math.cos(endAng), y2 = cy + R * Math.sin(endAng);
      var ix2 = cx + rIn * Math.cos(endAng), iy2 = cy + rIn * Math.sin(endAng);
      var ix1 = cx + rIn * Math.cos(startAng), iy1 = cy + rIn * Math.sin(startAng);
      var large = sweep > Math.PI ? 1 : 0;
      var col = colors[idx % colors.length];
      var d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' A' + R + ',' + R + ' 0 ' + large + ',1 ' + x2.toFixed(1) + ',' + y2.toFixed(1) +
              ' L' + ix2.toFixed(1) + ',' + iy2.toFixed(1) + ' A' + rIn + ',' + rIn + ' 0 ' + large + ',0 ' + ix1.toFixed(1) + ',' + iy1.toFixed(1) + ' Z';
      var nm = lang === 'ar' ? p.name_ar : p.name_en;
      svg.push('<path class="donut-seg" d="' + d + '" fill="' + col + '" stroke="var(--s-surface)" stroke-width="2.5" data-name="' + esc(nm) + '" data-val="' + p.targetM.toFixed(1) + '" data-pct="' + Math.round(share * 100) + '" style="cursor:pointer;"/>');
      startAng = endAng;

      // Right-hand structured visual legend bars
      var ly = 44 + idx * 58;
      svg.push('<rect x="270" y="' + ly + '" width="12" height="40" rx="6" fill="' + col + '"/>');
      svg.push('<text x="292" y="' + (ly + 16) + '" font-size="13" font-weight="700" fill="var(--s-ink)">' + esc(p.id + ' · ' + (nm.length > 26 ? nm.slice(0, 24) + '…' : nm)) + '</text>');
      svg.push('<text x="292" y="' + (ly + 36) + '" font-size="12" font-weight="600" fill="var(--s-muted)">SAR ' + p.targetM.toFixed(1) + 'M (' + Math.round(share * 100) + '%) · L5: ' + p.l5M.toFixed(1) + 'M</text>');
    });

    svg.push('<text x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle" font-size="18" font-weight="700" fill="var(--s-ink)">' + total.toFixed(1) + 'M</text>');
    svg.push('<text x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle" font-size="12" font-weight="600" fill="var(--s-muted)">SAR Target</text>');
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.donut-seg').forEach(function (el) {
      el.addEventListener('mouseenter', function (ev) {
        showTooltip(ev, '<strong>' + esc(el.getAttribute('data-name')) + '</strong><br>SAR ' + esc(el.getAttribute('data-val')) + 'M (' + esc(el.getAttribute('data-pct')) + '%)');
      });
      el.addEventListener('mousemove', moveTooltip);
      el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 4. Initiative Value vs. Slippage Risk Bubble Matrix
   */
  function renderRiskMatrix(container, model, lang, onSelectInit) {
    var inits = model.initiatives || [];
    var W = 540, H = 290, padL = 52, padR = 24, padT = 26, padB = 46;
    var cw = W - padL - padR, ch = H - padT - padB;
    var maxD = Math.max(6, Math.max.apply(null, inits.map(function (i) { return i.totalDelayMonths; }).concat([6])));
    var maxV = Math.max(20, Math.max.apply(null, inits.map(function (i) { return i.targetValueM; }).concat([24])) * 1.12);

    function xp(d) { return padL + (d / maxD) * cw; }
    function yp(v) { return padT + ch - (v / maxV) * ch; }

    var svg = [svgOpen(W, H, 'Value vs Slippage Risk Bubble Matrix')];
    var escX = xp(2);
    svg.push('<rect x="' + escX.toFixed(1) + '" y="' + padT + '" width="' + (W - padR - escX).toFixed(1) + '" height="' + ch + '" fill="var(--s-danger-bg)" opacity="0.55"/>');
    svg.push('<line x1="' + escX.toFixed(1) + '" y1="' + padT + '" x2="' + escX.toFixed(1) + '" y2="' + (padT + ch) + '" stroke="var(--s-danger)" stroke-dasharray="4,3"/>');
    svg.push('<text x="' + (escX + 6).toFixed(1) + '" y="' + (padT + 16) + '" font-size="12" font-weight="700" fill="var(--s-danger)">Escalation Zone (&gt;2m)</text>');

    for (var g = 0; g <= 3; g++) {
      var gv = (maxV / 3) * g;
      var gy = yp(gv);
      svg.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--s-border)" stroke-dasharray="3,3"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="12" fill="var(--s-muted)">' + Math.round(gv) + '</text>');
    }
    for (var d = 0; d <= maxD; d += 2) {
      svg.push('<text x="' + xp(d).toFixed(1) + '" y="' + (H - 18) + '" text-anchor="middle" font-size="12" fill="var(--s-muted)">' + d + 'm</text>');
    }

    inits.forEach(function (it) {
      var cx = xp(it.totalDelayMonths), cy = yp(it.targetValueM);
      var rad = Math.max(9, Math.min(20, Math.sqrt(it.targetValueM) * 3.1));
      var col = it.simRag === 'Green' ? '#0D6E5B' : (it.simRag === 'Amber' ? '#B45309' : '#B91C1C');
      var nm = lang === 'ar' ? it.title_ar : it.title_en;
      svg.push('<g class="risk-bubble" tabindex="0" data-id="' + it.id + '" data-name="' + esc(nm) + '" data-val="' + it.targetValueM.toFixed(1) + '" data-delay="' + it.totalDelayMonths + '" style="cursor:pointer;">');
      svg.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + rad.toFixed(1) + '" fill="' + col + '" fill-opacity="0.86" stroke="#FFFFFF" stroke-width="2"/>');
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (cy + 4).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">' + it.id.replace('INIT-', '') + '</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.risk-bubble').forEach(function (el) {
      el.addEventListener('click', function () { hideTooltip(); onSelectInit(el.getAttribute('data-id')); });
      el.addEventListener('mouseenter', function (ev) {
        showTooltip(ev, '<strong>' + esc(el.getAttribute('data-id')) + ' · ' + esc(el.getAttribute('data-name')) + '</strong><br>Target: SAR ' + esc(el.getAttribute('data-val')) + 'M · Delay: ' + esc(el.getAttribute('data-delay')) + ' mo');
      });
      el.addEventListener('mousemove', moveTooltip);
      el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 5. 16-Directorate ADKAR Intensity Visual Matrix (4x4 Executive Tiles)
   */
  function renderAdkarMatrix(container, model, lang, onSelectRegion) {
    var regs = (model.regions || []).slice(0, 16);
    var W = 680, H = 310, cols = 4, pad = 10, gap = 10;
    var tw = (W - pad * 2 - gap * (cols - 1)) / cols;
    var th = (H - pad * 2 - gap * 3) / 4;

    var svg = [svgOpen(W, H, '16 Directorate ADKAR Intensity Matrix')];
    regs.forEach(function (reg, idx) {
      var r = Math.floor(idx / cols), c = idx % cols;
      var x = pad + c * (tw + gap), y = pad + r * (th + gap);
      var col = reg.avgScore >= 75 ? '#0D6E5B' : (reg.avgScore >= 60 ? '#B45309' : '#B91C1C');
      var bg = reg.avgScore >= 75 ? 'var(--s-accent-bg)' : (reg.avgScore >= 60 ? 'var(--s-warning-bg)' : 'var(--s-danger-bg)');
      var nm = lang === 'ar' ? reg.name_ar : reg.name_en;
      if (nm.length > 14) nm = nm.slice(0, 13) + '…';

      svg.push('<g class="adkar-tile" tabindex="0" data-rid="' + reg.id + '" data-name="' + esc(lang === 'ar' ? reg.name_ar : reg.name_en) + '" data-score="' + reg.avgScore + '" data-blk="' + reg.blockingStage + '" style="cursor:pointer;">');
      svg.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + tw.toFixed(1) + '" height="' + th.toFixed(1) + '" rx="8" fill="' + bg + '" stroke="var(--s-border-strong)"/>');
      svg.push('<text x="' + (x + 10).toFixed(1) + '" y="' + (y + 22).toFixed(1) + '" font-size="12" font-weight="700" fill="var(--s-ink)">' + esc(nm) + '</text>');
      svg.push('<text x="' + (x + tw - 10).toFixed(1) + '" y="' + (y + 22).toFixed(1) + '" text-anchor="end" font-size="13" font-weight="700" fill="' + col + '">' + reg.avgScore + '</text>');
      svg.push('<rect x="' + (x + 10).toFixed(1) + '" y="' + (y + 34).toFixed(1) + '" width="' + (tw - 20).toFixed(1) + '" height="8" rx="4" fill="var(--s-surface)"/>');
      svg.push('<rect x="' + (x + 10).toFixed(1) + '" y="' + (y + 34).toFixed(1) + '" width="' + ((tw - 20) * (reg.avgScore / 100)).toFixed(1) + '" height="8" rx="4" fill="' + col + '"/>');
      svg.push('<text x="' + (x + 10).toFixed(1) + '" y="' + (y + 58).toFixed(1) + '" font-size="12" font-weight="600" fill="var(--s-muted)">Blk: ' + reg.blockingStage + ' (' + reg.blockingScore + ')</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.adkar-tile').forEach(function (el) {
      el.addEventListener('click', function () {
        if (onSelectRegion) onSelectRegion(el.getAttribute('data-rid'));
      });
      el.addEventListener('mouseenter', function (ev) {
        showTooltip(ev, '<strong>' + esc(el.getAttribute('data-name')) + '</strong><br>Avg ADKAR: ' + esc(el.getAttribute('data-score')) + ' · Blocking: ' + esc(el.getAttribute('data-blk')));
      });
      el.addEventListener('mousemove', moveTooltip);
      el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 6. L0–L5 Stage-Gate Funnel (Interactive SVG)
   */
  function renderFunnel(container, model, activeStage, lang, onSelectStage) {
    var gates = model.funnel.filter(function (b) { return b.stage !== 'L0'; });
    var maxT = Math.max(10, Math.max.apply(null, gates.map(function (g) { return g.targetM; })));

    var W = 540, H = 310, padL = 62, padR = 136, padT = 18, rowH = 54;
    var stageColors = { L1: '#475569', L2: '#92400E', L3: '#1D4ED8', L4: '#0B2545', L5: '#0D6E5B' };

    var svg = [svgOpen(W, H, 'Stage Gate Funnel')];
    gates.forEach(function (g, idx) {
      var y = padT + idx * rowH;
      var isActive = activeStage === g.stage;
      var barArea = W - padL - padR;
      var w = g.targetM > 0 ? Math.max(18, (g.targetM / maxT) * barArea) : 8;
      var color = stageColors[g.stage] || '#0B2545';

      svg.push('<g class="funnel-row" tabindex="0" data-stage="' + g.stage + '" style="cursor:pointer;">');
      svg.push('<rect x="6" y="' + y + '" width="' + (W - 12) + '" height="44" rx="8" fill="' + (isActive ? 'var(--s-surface-accent)' : 'transparent') + '" stroke="' + (isActive ? 'var(--s-brand)' : 'transparent') + '"/>');
      svg.push('<text x="18" y="' + (y + 27) + '" font-size="13" font-weight="700" fill="' + color + '">' + g.stage + '</text>');
      svg.push('<rect x="' + padL + '" y="' + (y + 10) + '" width="' + barArea + '" height="24" rx="6" fill="var(--s-surface-alt)"/>');
      svg.push('<rect class="fn-bar" x="' + padL + '" y="' + (y + 10) + '" width="' + w.toFixed(1) + '" height="24" rx="6" fill="' + color + '"/>');
      svg.push('<text x="' + (W - 14) + '" y="' + (y + 27) + '" text-anchor="end" font-size="12" font-weight="700" fill="var(--s-ink)">' + g.count + ' · ' + g.targetM.toFixed(1) + 'M</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.funnel-row').forEach(function (el) {
      el.addEventListener('click', function () { onSelectStage(el.getAttribute('data-stage')); });
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelectStage(el.getAttribute('data-stage')); }
      });
    });
  }

  /**
   * 7. Live Dependency Cascade DAG (SVG)
   */
  function renderDag(container, model, simState, lang, onSelectInit) {
    var inits = model.allInitiatives;
    var byId = {};
    inits.forEach(function (i) { byId[i.id] = i; });
    var depth = {};
    function getDepth(id) {
      if (depth[id] !== undefined) return depth[id];
      var item = byId[id];
      if (!item || !item.dependencies || item.dependencies.length === 0) { depth[id] = 0; return 0; }
      var maxParent = 0;
      item.dependencies.forEach(function (d) { maxParent = Math.max(maxParent, getDepth(d) + 1); });
      depth[id] = maxParent;
      return maxParent;
    }
    inits.forEach(function (i) { getDepth(i.id); });

    var layers = {}, maxLayer = 0;
    inits.forEach(function (i) {
      var d = depth[i.id]; maxLayer = Math.max(maxLayer, d);
      layers[d] = layers[d] || []; layers[d].push(i);
    });

    var W = 820, H = 440, nodeW = 152, nodeH = 48;
    var colGap = (W - 40 - nodeW) / Math.max(1, maxLayer);
    var pos = {};
    for (var l = 0; l <= maxLayer; l++) {
      var arr = layers[l] || [];
      var x = 20 + l * colGap;
      var slotH = (H - 30) / Math.max(1, arr.length);
      arr.forEach(function (it, idx) {
        pos[it.id] = { x: x, y: 15 + idx * slotH + (slotH - nodeH) / 2 };
      });
    }

    var svg = [svgOpen(W, H, 'Dependency Cascade Graph')];
    svg.push('<defs><marker id="arrowNorm" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#94A3B8"/></marker><marker id="arrowShock" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#B91C1C"/></marker></defs>');

    inits.forEach(function (it) {
      (it.dependencies || []).forEach(function (depId) {
        if (!pos[depId] || !pos[it.id]) return;
        var p1 = pos[depId], p2 = pos[it.id];
        var x1 = p1.x + nodeW, y1 = p1.y + nodeH / 2, x2 = p2.x - 4, y2 = p2.y + nodeH / 2;
        var cx1 = x1 + (x2 - x1) * 0.45, cx2 = x2 - (x2 - x1) * 0.45;
        var isShockedEdge = it.addedDelayMonths > 0 && byId[depId].addedDelayMonths > 0;
        svg.push('<path d="M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' C' + cx1.toFixed(1) + ',' + y1.toFixed(1) + ' ' + cx2.toFixed(1) + ',' + y2.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1) + '" fill="none" stroke="' + (isShockedEdge ? '#B91C1C' : '#94A3B8') + '" stroke-width="' + (isShockedEdge ? '2.5' : '1.4') + '" marker-end="url(#' + (isShockedEdge ? 'arrowShock' : 'arrowNorm') + ')"/>');
      });
    });

    inits.forEach(function (it) {
      var p = pos[it.id];
      var isOrigin = simState.shockInitId === it.id && simState.extraDelayMonths > 0;
      var isRippled = !isOrigin && it.addedDelayMonths > 0;
      var bg = 'var(--s-surface)', stroke = 'var(--s-border-strong)', strokeW = '1.3';
      if (isOrigin) { bg = 'var(--s-danger-bg)'; stroke = '#B91C1C'; strokeW = '2.6'; }
      else if (isRippled) { bg = 'var(--s-warning-bg)'; stroke = '#B45309'; strokeW = '2.2'; }
      else if (it.simRag === 'Red') stroke = '#EF4444';
      else if (it.simRag === 'Green') stroke = '#0D6E5B';

      var fullTitle = lang === 'ar' ? it.title_ar : it.title_en;
      var shortTitle = fullTitle.length > 17 ? fullTitle.slice(0, 15) + '…' : fullTitle;
      svg.push('<g class="' + (isOrigin ? 'dag-node dag-node-origin' : 'dag-node') + '" tabindex="0" data-id="' + it.id + '" data-title="' + esc(fullTitle) + '" data-stage="' + it.stage + '" data-target="' + it.targetValueM.toFixed(1) + '" data-delay="' + it.totalDelayMonths + '" data-added="' + it.addedDelayMonths + '" style="cursor:pointer;">');
      svg.push('<rect x="' + p.x.toFixed(1) + '" y="' + p.y.toFixed(1) + '" width="' + nodeW + '" height="' + nodeH + '" rx="8" fill="' + bg + '" stroke="' + stroke + '" stroke-width="' + strokeW + '"/>');
      svg.push('<text x="' + (p.x + 8).toFixed(1) + '" y="' + (p.y + 18).toFixed(1) + '" font-size="12" font-weight="700" fill="var(--s-ink)">' + it.id + ' · ' + it.stage + '</text>');
      if (it.addedDelayMonths > 0) {
        svg.push('<text x="' + (p.x + nodeW - 7).toFixed(1) + '" y="' + (p.y + 18).toFixed(1) + '" text-anchor="end" font-size="12" font-weight="700" fill="var(--s-danger)">+' + it.addedDelayMonths + 'm</text>');
      } else {
        svg.push('<text x="' + (p.x + nodeW - 7).toFixed(1) + '" y="' + (p.y + 18).toFixed(1) + '" text-anchor="end" font-size="12" font-weight="600" fill="var(--s-muted)">' + it.targetValueM.toFixed(1) + 'M</text>');
      }
      svg.push('<text x="' + (p.x + 8).toFixed(1) + '" y="' + (p.y + 37).toFixed(1) + '" font-size="12" fill="var(--s-muted)">' + esc(shortTitle) + '</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.dag-node').forEach(function (el) {
      el.addEventListener('click', function () { hideTooltip(); onSelectInit(el.getAttribute('data-id')); });
      el.addEventListener('mouseenter', function (ev) {
        var added = Number(el.getAttribute('data-added') || 0);
        showTooltip(ev, '<strong>' + esc(el.getAttribute('data-id')) + ' · ' + esc(el.getAttribute('data-stage')) + '</strong><br>' + esc(el.getAttribute('data-title')) + '<br>Target: SAR ' + esc(el.getAttribute('data-target')) + 'M · Delay: ' + esc(el.getAttribute('data-delay')) + ' mo' + (added > 0 ? ' (<strong>+' + added + 'm cascade</strong>)' : ''));
      });
      el.addEventListener('mousemove', moveTooltip);
      el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 8. 5x5 Risk Severity Heatmap
   */
  function renderHeatmap(container, raidItems, lang, selectedCell, onSelectCell) {
    var W = 380, H = 340, padL = 56, padT = 18, cell = 52;
    var counts = {};
    raidItems.forEach(function (r) { var k = r.likelihood + '-' + r.impact; counts[k] = (counts[k] || 0) + 1; });

    var svg = [svgOpen(W, H, '5x5 Risk Heatmap')];
    for (var l = 5; l >= 1; l--) {
      var rowIdx = 5 - l, y = padT + rowIdx * (cell + 4);
      svg.push('<text x="' + (padL - 10) + '" y="' + (y + cell / 2 + 4) + '" text-anchor="end" font-size="12" font-weight="600" fill="var(--s-muted)">L' + l + '</text>');
      for (var imp = 1; imp <= 5; imp++) {
        var x = padL + (imp - 1) * (cell + 4), sev = l * imp;
        var fill = '#ECFDF5', textCol = '#0D6E5B';
        if (sev >= 15) { fill = '#FEE2E2'; textCol = '#B91C1C'; }
        else if (sev >= 8) { fill = '#FEF3C7'; textCol = '#92400E'; }
        var key = l + '-' + imp, cnt = counts[key] || 0, isSel = selectedCell === key;
        svg.push('<g class="heatmap-cell" tabindex="0" data-cell="' + key + '">');
        svg.push('<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="6" fill="' + fill + '" stroke="' + (isSel ? '#0B2545' : '#CBD5E1') + '" stroke-width="' + (isSel ? '2.5' : '1') + '"/>');
        if (cnt > 0) {
          svg.push('<circle cx="' + (x + cell / 2) + '" cy="' + (y + cell / 2) + '" r="14" fill="' + textCol + '"/>');
          svg.push('<text x="' + (x + cell / 2) + '" y="' + (y + cell / 2 + 4) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">' + cnt + '</text>');
        } else {
          svg.push('<text x="' + (x + cell - 6) + '" y="' + (y + cell - 7) + '" text-anchor="end" font-size="12" fill="' + textCol + '">' + sev + '</text>');
        }
        svg.push('</g>');
      }
    }
    for (var imp2 = 1; imp2 <= 5; imp2++) {
      svg.push('<text x="' + (padL + (imp2 - 1) * (cell + 4) + cell / 2) + '" y="' + (padT + 5 * (cell + 4) + 16) + '" text-anchor="middle" font-size="12" font-weight="600" fill="var(--s-muted)">I' + imp2 + '</text>');
    }
    svg.push('<text x="' + (padL + 136) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="12" font-weight="700" fill="var(--s-ink)">' + esc(lang === 'ar' ? 'الاحتمالية (L) مقابل الأثر (I)' : 'Likelihood (L) vs. Impact (I)') + '</text>');
    svg.push('</svg>');
    container.innerHTML = svg.join('');
    container.querySelectorAll('.heatmap-cell').forEach(function (el) {
      el.addEventListener('click', function () { onSelectCell(el.getAttribute('data-cell')); });
    });
  }

  root.VROCharts = {
    renderWaterfall: renderWaterfall,
    renderTrajectory: renderTrajectory,
    renderPillarDonut: renderPillarDonut,
    renderRiskMatrix: renderRiskMatrix,
    renderAdkarMatrix: renderAdkarMatrix,
    renderFunnel: renderFunnel,
    renderDag: renderDag,
    renderHeatmap: renderHeatmap
  };
}(typeof self !== 'undefined' ? self : this));
