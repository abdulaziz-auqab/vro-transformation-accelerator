(function (root) {
  'use strict';

  var uidSeq = 0;
  function uid(prefix) { return prefix + '_' + (++uidSeq); }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function showTooltip(evt, htmlContent) {
    var tip = document.getElementById('chartTooltip');
    if (!tip) return;
    tip.innerHTML = htmlContent; tip.classList.add('visible'); tip.setAttribute('aria-hidden', 'false'); moveTooltip(evt);
  }
  function moveTooltip(evt) {
    var tip = document.getElementById('chartTooltip');
    if (!tip) return;
    var x = evt.clientX + 14, y = evt.clientY + 14;
    if (x + 270 > window.innerWidth) x = Math.max(8, evt.clientX - 260);
    if (y + 110 > window.innerHeight) y = Math.max(8, evt.clientY - 100);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideTooltip() {
    var tip = document.getElementById('chartTooltip');
    if (tip) { tip.classList.remove('visible'); tip.setAttribute('aria-hidden', 'true'); }
  }
  function svgOpen(W, H, label) {
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" dir="ltr" style="min-width:' + W + 'px;width:100%;height:auto;display:block;direction:ltr;unicode-bidi:isolate;" role="img" aria-label="' + esc(label) + '">';
  }

  /**
   * 0. End-to-End Sankey Flow Diagram (MECE Pillars -> Gate Tier -> Realized / Audit Gap / Leakage)
   */
  function renderSankey(container, model, lang, activePillar, onSelectPillar) {
    if (!container) return;
    var interactive = typeof onSelectPillar === 'function';
    var inits = model.initiatives || [];
    var pList = (model.pillars || []).map(function (p, idx) {
      var l5 = p.l5M, pend = Math.max(0, p.l4M - p.l5M), leak = Math.max(0, p.targetM - p.l4M);
      return { id: p.id, name: lang === 'ar' ? p.name_ar : p.name_en, val: p.targetM, l5: l5, pend: pend, leak: leak, idx: idx };
    });

    var W = 1040, H = 290, padT = 22, padB = 22, nodeW = 24;
    var pColors = ['#0D6E5B', '#1D4ED8', 'var(--ch-navy)', '#92400E'];
    var sarUnit = lang === 'ar' ? 'م.ر ' : 'SAR ';
    var curPrefix = lang === 'ar' ? 'مليون ريال' : 'SAR M';

    var sumP = Math.max(0.1, pList.reduce(function (s, p) { return s + p.val; }, 0));
    var midVals = [
      { id: 'L5', label: lang === 'ar' ? 'مدقق مالياً (L5)' : 'L5 Finance-Audited', val: model.kpis.l5TotalM, col: '#0D6E5B' },
      { id: 'GAP', label: lang === 'ar' ? 'أثر L4 بانتظار التدقيق' : 'L4 Active (Audit Backlog)', val: Math.max(0, model.kpis.l4TotalM - model.kpis.l5TotalM), col: '#1D4ED8' },
      { id: 'LEAK', label: lang === 'ar' ? 'تسرب وفجوة اعتماد' : 'Unapproved & Slippage Leakage', val: Math.max(0, sumP - model.kpis.l4TotalM), col: '#B91C1C' }
    ];
    var sumM = Math.max(0.1, midVals.reduce(function (s, m) { return s + m.val; }, 0));
    var outVals = [
      { id: 'REAL', label: lang === 'ar' ? 'أثر معتمد بالميزانية' : 'Locked Value in P&L', val: model.kpis.l5TotalM, col: '#0D6E5B' },
      { id: 'REC', label: lang === 'ar' ? 'قيمة قابلة للاسترداد' : 'Recoverable Value Pool', val: Math.max(0, sumP - model.kpis.l5TotalM), col: '#92400E' }
    ];

    var xLeft = 178, xMid = 512, xRight = 838;
    var svg = [svgOpen(W, H, lang === 'ar' ? 'مخطط تدفق قيمة المحفظة' : 'Portfolio Value Flow Sankey')];

    function layoutCol(arr, tot, gapPx) {
      var usable = H - padT - padB - Math.max(0, arr.length - 1) * gapPx;
      var y = padT;
      return arr.map(function (it) {
        var h = Math.max(14, (it.val / tot) * usable);
        var res = Object.assign({}, it, { y: y, h: h, offOut: 0, offIn: 0 });
        y += h + gapPx;
        return res;
      });
    }
    var nLeft = layoutCol(pList, sumP, 12);
    var nMid = layoutCol(midVals, sumM, 18);
    var nRight = layoutCol(outVals, sumM, 26);

    function ribbon(x1, y1, h1, x2, y2, h2, fill, tipHtml, pid) {
      var cx1 = x1 + (x2 - x1) * 0.48, cx2 = x2 - (x2 - x1) * 0.48;
      var d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) +
              ' C' + cx1.toFixed(1) + ',' + y1.toFixed(1) + ' ' + cx2.toFixed(1) + ',' + y2.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1) +
              ' L' + x2.toFixed(1) + ',' + (y2 + h2).toFixed(1) +
              ' C' + cx2.toFixed(1) + ',' + (y2 + h2).toFixed(1) + ' ' + cx1.toFixed(1) + ',' + (y1 + h1).toFixed(1) + ' ' + x1.toFixed(1) + ',' + (y1 + h1).toFixed(1) + ' Z';
      var cur = (interactive && pid) ? ' style="cursor:pointer;transition:opacity 0.15s ease;"' : ' style="transition:opacity 0.15s ease;"';
      svg.push('<path class="sk-rib" d="' + d + '" fill="' + fill + '" data-tip="' + esc(tipHtml) + '" data-pid="' + esc(pid || '') + '"' + cur + '/>');
    }

    nLeft.forEach(function (pl) {
      [['l5', 0], ['pend', 1], ['leak', 2]].forEach(function (pair) {
        var amt = pl[pair[0]], mNode = nMid[pair[1]];
        if (amt <= 0.05) return;
        var hSrc = (amt / Math.max(0.1, pl.val)) * pl.h;
        var hDst = (amt / Math.max(0.1, mNode.val)) * mNode.h;
        ribbon(xLeft + nodeW, pl.y + pl.offOut, hSrc, xMid, mNode.y + mNode.offIn, hDst, mNode.col, pl.id + ' → ' + mNode.label + ': ' + amt.toFixed(1) + 'M (' + curPrefix + ')', pl.id);
        pl.offOut += hSrc;
        mNode.offIn += hDst;
      });
    });

    ribbon(xMid + nodeW, nMid[0].y, nMid[0].h, xRight, nRight[0].y, nRight[0].h, '#0D6E5B', nMid[0].label + ': ' + nMid[0].val.toFixed(1) + 'M', '');
    var h1b = nMid[1].h, h2b = nMid[2].h;
    var r1Tot = Math.max(0.1, nMid[1].val + nMid[2].val);
    var dst1 = (nMid[1].val / r1Tot) * nRight[1].h, dst2 = nRight[1].h - dst1;
    ribbon(xMid + nodeW, nMid[1].y, h1b, xRight, nRight[1].y, dst1, '#1D4ED8', nMid[1].label + ': ' + nMid[1].val.toFixed(1) + 'M', '');
    ribbon(xMid + nodeW, nMid[2].y, h2b, xRight, nRight[1].y + dst1, dst2, '#B91C1C', nMid[2].label + ': ' + nMid[2].val.toFixed(1) + 'M', '');

    nLeft.forEach(function (n, i) {
      var c = pColors[i % pColors.length], isAct = activePillar === n.id;
      var attr = interactive ? ' tabindex="0" role="button" style="cursor:pointer;"' : '';
      svg.push('<g class="sk-node" data-pid="' + n.id + '"' + attr + '>');
      svg.push('<rect x="' + xLeft + '" y="' + n.y.toFixed(1) + '" width="' + nodeW + '" height="' + n.h.toFixed(1) + '" rx="5" fill="' + c + '" stroke="' + (isAct ? 'var(--s-ink)' : 'none') + '" stroke-width="2.5"/>');
      var nm = n.name.length > 20 ? n.name.slice(0, 18) + '…' : n.name;
      svg.push('<text x="' + (xLeft - 10) + '" y="' + (n.y + n.h / 2 - 2).toFixed(1) + '" text-anchor="end" font-size="12" font-weight="700" fill="var(--s-ink)">' + esc(n.id + ' · ' + nm) + '</text>');
      svg.push('<text x="' + (xLeft - 10) + '" y="' + (n.y + n.h / 2 + 13).toFixed(1) + '" text-anchor="end" font-size="12" font-weight="600" fill="var(--s-muted)">' + esc(sarUnit) + n.val.toFixed(1) + 'M</text>');
      svg.push('</g>');
    });
    nMid.forEach(function (n) {
      svg.push('<rect x="' + xMid + '" y="' + n.y.toFixed(1) + '" width="' + nodeW + '" height="' + n.h.toFixed(1) + '" rx="5" fill="' + n.col + '"/>');
      svg.push('<text x="' + (xMid + nodeW / 2) + '" y="' + (n.y + n.h / 2 - 2).toFixed(1) + '" text-anchor="middle" paint-order="stroke" stroke="var(--s-surface)" stroke-width="4" font-size="12" font-weight="700" fill="var(--s-ink)">' + esc(n.label) + '</text>');
      svg.push('<text x="' + (xMid + nodeW / 2) + '" y="' + (n.y + n.h / 2 + 13).toFixed(1) + '" text-anchor="middle" paint-order="stroke" stroke="var(--s-surface)" stroke-width="4" font-size="12" font-weight="700" fill="' + n.col + '">' + esc(sarUnit) + n.val.toFixed(1) + 'M</text>');
    });
    nRight.forEach(function (n) {
      svg.push('<rect x="' + xRight + '" y="' + n.y.toFixed(1) + '" width="' + nodeW + '" height="' + n.h.toFixed(1) + '" rx="5" fill="' + n.col + '"/>');
      svg.push('<text x="' + (xRight + nodeW + 10) + '" y="' + (n.y + n.h / 2 - 2).toFixed(1) + '" font-size="12" font-weight="700" fill="var(--s-ink)">' + esc(n.label) + '</text>');
      svg.push('<text x="' + (xRight + nodeW + 10) + '" y="' + (n.y + n.h / 2 + 13).toFixed(1) + '" font-size="12" font-weight="700" fill="' + n.col + '">' + esc(sarUnit) + n.val.toFixed(1) + 'M (' + Math.round((n.val / sumP) * 100) + '%)</text>');
    });

    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.sk-rib').forEach(function (el) {
      el.setAttribute('fill-opacity', '0.32');
      el.addEventListener('mouseenter', function (ev) { el.setAttribute('fill-opacity', '0.68'); showTooltip(ev, esc(el.getAttribute('data-tip'))); });
      el.addEventListener('mousemove', moveTooltip);
      el.addEventListener('mouseleave', function () { el.setAttribute('fill-opacity', '0.32'); hideTooltip(); });
      if (interactive) {
        el.addEventListener('click', function () { var pid = el.getAttribute('data-pid'); if (pid) onSelectPillar(pid); });
      }
    });
    if (interactive) {
      container.querySelectorAll('.sk-node').forEach(function (el) {
        el.addEventListener('click', function () { onSelectPillar(el.getAttribute('data-pid')); });
        el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelectPillar(el.getAttribute('data-pid')); } });
      });
    }
  }

  /**
   * 1. Gradient Value Realization Waterfall Bridge
   */
  function renderWaterfall(container, model, lang) {
    if (!container) return;
    var labels = root.VROI18n.t(lang, 'wfLabels');
    var steps = model.waterfall;
    var targetTotal = Math.max(1, model.kpis.targetTotalM || 186.5);
    var maxVal = Math.max(10, targetTotal * 1.15);

    var W = 580, H = 300, padL = 46, padR = 16, padT = 32, padB = 62;
    var chartW = W - padL - padR, chartH = H - padT - padB;
    var stepW = chartW / steps.length, barW = Math.min(52, stepW * 0.62);
    function yPos(v) { return padT + chartH - (Math.max(0, v) / maxVal) * chartH; }

    var idNavy = uid('wfNavy'), idRed = uid('wfRed'), idBlue = uid('wfBlue'), idTeal = uid('wfTeal');
    var svg = [svgOpen(W, H, lang === 'ar' ? 'جسر تحقق القيمة الشلالي' : 'Value Realization Waterfall')];
    svg.push('<defs>' +
      '<linearGradient id="' + idNavy + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2563EB"/><stop offset="100%" stop-color="var(--ch-navy)"/></linearGradient>' +
      '<linearGradient id="' + idRed + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#EF4444"/><stop offset="100%" stop-color="#991B1B"/></linearGradient>' +
      '<linearGradient id="' + idBlue + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3B82F6"/><stop offset="100%" stop-color="#1D4ED8"/></linearGradient>' +
      '<linearGradient id="' + idTeal + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10B981"/><stop offset="100%" stop-color="#0D6E5B"/></linearGradient>' +
    '</defs>');

    for (var g = 0; g <= 4; g++) {
      var gv = (maxVal / 4) * g, gy = yPos(gv);
      svg.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--s-border)" stroke-dasharray="3,3"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="12" fill="var(--s-muted)">' + Math.round(gv) + '</text>');
    }

    steps.forEach(function (st, idx) {
      var cx = padL + idx * stepW + stepW / 2, x = cx - barW / 2;
      var topY = yPos(Math.max(st.start, st.end)), botY = yPos(Math.min(st.start, st.end)), h = Math.max(4, botY - topY);
      var fill = 'url(#' + idNavy + ')', tc = 'var(--s-ink)';
      if (st.type === 'delta') { fill = 'url(#' + idRed + ')'; tc = 'var(--s-danger)'; }
      else if (st.type === 'subtotal') { fill = 'url(#' + idBlue + ')'; tc = 'var(--s-brand)'; }
      else if (st.type === 'final') { fill = 'url(#' + idTeal + ')'; tc = 'var(--s-accent)'; }

      if (idx > 0) {
        var prev = steps[idx - 1], cy = yPos(prev.type === 'delta' ? prev.start : prev.end);
        svg.push('<line x1="' + (padL + (idx - 1) * stepW + stepW / 2 + barW / 2).toFixed(1) + '" y1="' + cy.toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + cy.toFixed(1) + '" stroke="var(--s-border-strong)" stroke-dasharray="3,2"/>');
      }
      var pct = Math.round((Math.abs(st.value) / targetTotal) * 100), lbl = labels[st.key] || st.key;
      svg.push('<g class="wf-group" tabindex="0" data-label="' + esc(lbl) + '" data-val="' + st.value.toFixed(1) + '" data-pct="' + pct + '">');
      svg.push('<rect class="wf-bar" x="' + x.toFixed(1) + '" y="' + topY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="5" fill="' + fill + '"/>');
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (topY - 7).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="' + tc + '">' + st.value.toFixed(1) + 'M</text>');
      var words = lbl.split(' '), l1 = words.slice(0, Math.ceil(words.length / 2)).join(' '), l2 = words.slice(Math.ceil(words.length / 2)).join(' ');
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (H - 36) + '" text-anchor="middle" font-size="12" font-weight="600" fill="var(--s-muted)">' + esc(l1) + '</text>');
      if (l2) svg.push('<text x="' + cx.toFixed(1) + '" y="' + (H - 18) + '" text-anchor="middle" font-size="12" font-weight="600" fill="var(--s-muted)">' + esc(l2) + '</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');
    var curTxt = lang === 'ar' ? 'مليون ريال ' : 'SAR ';
    container.querySelectorAll('.wf-group').forEach(function (el) {
      el.addEventListener('mouseenter', function (ev) { showTooltip(ev, '<strong>' + esc(el.getAttribute('data-label')) + '</strong><br>' + curTxt + esc(el.getAttribute('data-val')) + 'M (' + esc(el.getAttribute('data-pct')) + '%)'); });
      el.addEventListener('mousemove', moveTooltip); el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 2. Monthly Cumulative L4 vs. L5 Trajectory with TradingView Crosshair Scrubber
   */
  function renderTrajectory(container, model, horizonMonths, lang) {
    if (!container) return;
    var hM = horizonMonths || 12, k = model.kpis;
    var isAr = lang === 'ar';
    var monthsAll = isAr
      ? ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
      : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var months = monthsAll.slice(12 - hM);
    var weightsL4 = [0.12, 0.21, 0.30, 0.38, 0.47, 0.56, 0.65, 0.74, 0.82, 0.89, 0.95, 1.0].slice(12 - hM);
    var weightsL5 = [0.06, 0.11, 0.17, 0.23, 0.31, 0.40, 0.50, 0.60, 0.71, 0.81, 0.91, 1.0].slice(12 - hM);
    var ptsL4 = months.map(function (m, i) { return { m: m, v: +(k.l4TotalM * weightsL4[i]).toFixed(1) }; });
    var ptsL5 = months.map(function (m, i) { return { m: m, v: +(k.l5TotalM * weightsL5[i]).toFixed(1) }; });

    var W = 540, H = 300, padL = 44, padR = 72, padT = 30, padB = 46;
    var cw = W - padL - padR, ch = H - padT - padB;
    var maxV = Math.max(20, Math.max(k.l4TotalM, k.l5TotalM) * 1.18);
    function xp(i) { return padL + (months.length > 1 ? (i / (months.length - 1)) * cw : cw / 2); }
    function yp(v) { return padT + ch - (v / maxV) * ch; }

    var idAreaB = uid('areaBlue'), idAreaT = uid('areaTeal');
    var svg = [svgOpen(W, H, isAr ? 'المسار الشهري للأثر التشغيلي والمدقق' : 'L4 vs L5 Realization Trajectory')];
    svg.push('<defs>' +
      '<linearGradient id="' + idAreaB + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2563EB" stop-opacity="0.32"/><stop offset="100%" stop-color="#2563EB" stop-opacity="0.02"/></linearGradient>' +
      '<linearGradient id="' + idAreaT + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10B981" stop-opacity="0.36"/><stop offset="100%" stop-color="#10B981" stop-opacity="0.04"/></linearGradient>' +
    '</defs>');
    for (var g = 0; g <= 4; g++) {
      var gv = (maxV / 4) * g, gy = yp(gv);
      svg.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--s-border)" stroke-dasharray="3,3"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="12" fill="var(--s-muted)">' + Math.round(gv) + '</text>');
    }
    var pL4 = ptsL4.map(function (p, i) { return (i === 0 ? 'M' : 'L') + xp(i).toFixed(1) + ',' + yp(p.v).toFixed(1); }).join(' ');
    var pL5 = ptsL5.map(function (p, i) { return (i === 0 ? 'M' : 'L') + xp(i).toFixed(1) + ',' + yp(p.v).toFixed(1); }).join(' ');
    svg.push('<path d="' + pL4 + ' L' + xp(ptsL4.length - 1).toFixed(1) + ',' + (padT + ch) + ' L' + xp(0).toFixed(1) + ',' + (padT + ch) + ' Z" fill="url(#' + idAreaB + ')"/>');
    svg.push('<path d="' + pL5 + ' L' + xp(ptsL5.length - 1).toFixed(1) + ',' + (padT + ch) + ' L' + xp(0).toFixed(1) + ',' + (padT + ch) + ' Z" fill="url(#' + idAreaT + ')"/>');
    svg.push('<path d="' + pL4 + '" fill="none" stroke="#2563EB" stroke-width="3" stroke-linecap="round"/>');
    svg.push('<path d="' + pL5 + '" fill="none" stroke="#10B981" stroke-width="3" stroke-linecap="round"/>');

    months.forEach(function (m, i) {
      if (i % Math.ceil(months.length / 6) === 0 || i === months.length - 1) {
        svg.push('<text x="' + xp(i).toFixed(1) + '" y="' + (H - 16) + '" text-anchor="middle" font-size="12" fill="var(--s-muted)">' + esc(m) + '</text>');
      }
    });

    var y4 = yp(k.l4TotalM), y5 = yp(k.l5TotalM);
    if (Math.abs(y5 - y4) < 26) {
      y4 = Math.max(padT + 12, Math.min(y4, y5) - 13);
      y5 = Math.min(padT + ch - 12, y4 + 26);
    }
    svg.push('<rect x="' + (W - padR + 6) + '" y="' + (y4 - 12).toFixed(1) + '" width="62" height="24" rx="12" fill="#1D4ED8"/><text x="' + (W - padR + 37) + '" y="' + (y4 + 4).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">' + k.l4TotalM.toFixed(1) + 'M</text>');
    svg.push('<rect x="' + (W - padR + 6) + '" y="' + (y5 - 12).toFixed(1) + '" width="62" height="24" rx="12" fill="#0D6E5B"/><text x="' + (W - padR + 37) + '" y="' + (y5 + 4).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">' + k.l5TotalM.toFixed(1) + 'M</text>');

    var legL4 = isAr ? 'التشغيل الفعلي L4' : 'L4 Run-Rate';
    var legL5 = isAr ? 'المدقق مالياً L5' : 'L5 Audited';
    svg.push('<circle cx="' + (padL + 10) + '" cy="14" r="5" fill="#2563EB"/><text x="' + (padL + 20) + '" y="18" font-size="12" font-weight="600" fill="var(--s-ink)">' + esc(legL4) + '</text>');
    svg.push('<circle cx="' + (padL + 148) + '" cy="14" r="5" fill="#10B981"/><text x="' + (padL + 158) + '" y="18" font-size="12" font-weight="600" fill="var(--s-ink)">' + esc(legL5) + '</text>');

    svg.push('<g class="xhair" style="opacity:0;pointer-events:none;">' +
      '<line class="xh-line" x1="0" y1="' + padT + '" x2="0" y2="' + (padT + ch) + '" stroke="var(--s-ink)" stroke-dasharray="4,3" stroke-opacity="0.55"/>' +
      '<circle class="xh-c4" cx="0" cy="0" r="6" fill="#2563EB" stroke="#FFFFFF" stroke-width="2"/>' +
      '<circle class="xh-c5" cx="0" cy="0" r="6" fill="#10B981" stroke="#FFFFFF" stroke-width="2"/>' +
    '</g>');
    svg.push('<rect class="xh-hit" x="' + padL + '" y="' + padT + '" width="' + cw + '" height="' + ch + '" fill="transparent" style="cursor:crosshair;"/>');
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    var hit = container.querySelector('.xh-hit'), xg = container.querySelector('.xhair'), xLine = container.querySelector('.xh-line'), c4 = container.querySelector('.xh-c4'), c5 = container.querySelector('.xh-c5'), svgEl = container.querySelector('svg');
    if (hit && svgEl) {
      hit.addEventListener('mousemove', function (ev) {
        var r = svgEl.getBoundingClientRect();
        var mx = ((ev.clientX - r.left) / r.width) * W;
        var ratio = Math.max(0, Math.min(1, (mx - padL) / cw));
        var idx = Math.round(ratio * (months.length - 1));
        var px = xp(idx);
        xg.style.opacity = '1';
        xLine.setAttribute('x1', px.toFixed(1)); xLine.setAttribute('x2', px.toFixed(1));
        c4.setAttribute('cx', px.toFixed(1)); c4.setAttribute('cy', yp(ptsL4[idx].v).toFixed(1));
        c5.setAttribute('cx', px.toFixed(1)); c5.setAttribute('cy', yp(ptsL5[idx].v).toFixed(1));
        var hdr = isAr ? (months[idx] + ' 2026 · المسار') : (months[idx] + ' 2026 Run-Rate');
        var l4t = isAr ? 'التشغيل L4: ' : 'L4 Active: SAR ';
        var l5t = isAr ? 'المدقق L5: ' : 'L5 Audited: SAR ';
        showTooltip(ev, '<strong>' + esc(hdr) + '</strong><br>' + l4t + ptsL4[idx].v.toFixed(1) + 'M<br>' + l5t + ptsL5[idx].v.toFixed(1) + 'M');
      });
      hit.addEventListener('mouseleave', function () { xg.style.opacity = '0'; hideTooltip(); });
    }
  }

  /**
   * 3. Strategic Pillar Share Radial Donut Ring (Click-to-filter)
   */
  function renderPillarDonut(container, model, lang, activePillar, onSelectPillar) {
    if (!container) return;
    var interactive = typeof onSelectPillar === 'function';
    var pillars = model.pillars || [];
    var total = Math.max(0.1, pillars.reduce(function (s, p) { return s + p.targetM; }, 0));
    var colors = ['#0D6E5B', '#1D4ED8', 'var(--ch-navy)', '#92400E'];
    var W = 540, H = 290, cx = 128, cy = 145, R = 94, rIn = 44;
    var svg = [svgOpen(W, H, lang === 'ar' ? 'توزيع الركائز الاستراتيجية' : 'Strategic Pillar Share Ring')];

    var startAng = -Math.PI / 2;
    pillars.forEach(function (p, idx) {
      var share = p.targetM / total, sweep = Math.max(0.05, share * Math.PI * 2), endAng = startAng + sweep;
      var x1 = cx + R * Math.cos(startAng), y1 = cy + R * Math.sin(startAng), x2 = cx + R * Math.cos(endAng), y2 = cy + R * Math.sin(endAng);
      var ix2 = cx + rIn * Math.cos(endAng), iy2 = cy + rIn * Math.sin(endAng), ix1 = cx + rIn * Math.cos(startAng), iy1 = cy + rIn * Math.sin(startAng);
      var large = sweep > Math.PI ? 1 : 0, col = colors[idx % colors.length], nm = lang === 'ar' ? p.name_ar : p.name_en;
      var d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' A' + R + ',' + R + ' 0 ' + large + ',1 ' + x2.toFixed(1) + ',' + y2.toFixed(1) + ' L' + ix2.toFixed(1) + ',' + iy2.toFixed(1) + ' A' + rIn + ',' + rIn + ' 0 ' + large + ',0 ' + ix1.toFixed(1) + ',' + iy1.toFixed(1) + ' Z';
      var isAct = activePillar === p.id;
      var curAttr = interactive ? ' tabindex="0" role="button" style="cursor:pointer;"' : '';
      svg.push('<path class="donut-seg" d="' + d + '" fill="' + col + '" stroke="' + (isAct ? 'var(--s-ink)' : 'var(--s-surface)') + '" stroke-width="' + (isAct ? '4' : '2.5') + '" data-pid="' + p.id + '" data-name="' + esc(nm) + '" data-val="' + p.targetM.toFixed(1) + '" data-pct="' + Math.round(share * 100) + '"' + curAttr + '/>');
      startAng = endAng;

      var ly = 44 + idx * 58;
      var sarPrefix = lang === 'ar' ? 'م.ر ' : 'SAR ';
      var l5Prefix = lang === 'ar' ? 'مدقق L5: ' : 'L5: ';
      svg.push('<g class="donut-legend-hit" data-pid="' + p.id + '"' + curAttr + '>');
      svg.push('<rect x="250" y="' + (ly - 4) + '" width="282" height="48" rx="8" fill="' + (isAct ? 'var(--s-surface-accent)' : 'transparent') + '" stroke="' + (isAct ? 'var(--s-brand)' : 'transparent') + '"/>');
      svg.push('<rect x="256" y="' + ly + '" width="12" height="40" rx="6" fill="' + col + '"/>');
      svg.push('<text x="278" y="' + (ly + 16) + '" font-size="12" font-weight="700" fill="var(--s-ink)">' + esc(p.id + ' · ' + (nm.length > 26 ? nm.slice(0, 24) + '…' : nm)) + '</text>');
      svg.push('<text x="278" y="' + (ly + 36) + '" font-size="12" font-weight="600" fill="var(--s-muted)">' + sarPrefix + p.targetM.toFixed(1) + 'M (' + Math.round(share * 100) + '%) · ' + l5Prefix + p.l5M.toFixed(1) + 'M</text>');
      svg.push('</g>');
    });
    svg.push('<text x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle" font-size="16" font-weight="700" fill="var(--s-ink)">' + total.toFixed(1) + 'M</text>');
    svg.push('<text x="' + cx + '" y="' + (cy + 14) + '" text-anchor="middle" font-size="12" font-weight="600" fill="var(--s-muted)">' + esc(lang === 'ar' ? 'المستهدف' : 'SAR Target') + '</text>');
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    var tipSar = lang === 'ar' ? 'المستهدف: ' : 'SAR ';
    container.querySelectorAll('.donut-seg').forEach(function (el) {
      if (interactive) {
        el.addEventListener('click', function () { onSelectPillar(el.getAttribute('data-pid')); });
        el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelectPillar(el.getAttribute('data-pid')); } });
      }
      el.addEventListener('mouseenter', function (ev) { showTooltip(ev, '<strong>' + esc(el.getAttribute('data-name')) + '</strong><br>' + tipSar + esc(el.getAttribute('data-val')) + 'M (' + esc(el.getAttribute('data-pct')) + '%)'); });
      el.addEventListener('mousemove', moveTooltip); el.addEventListener('mouseleave', hideTooltip);
    });
    if (interactive) {
      container.querySelectorAll('.donut-legend-hit').forEach(function (el) {
        el.addEventListener('click', function () { onSelectPillar(el.getAttribute('data-pid')); });
        el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelectPillar(el.getAttribute('data-pid')); } });
      });
    }
  }

  /**
   * 4. Initiative Value vs. Slippage Risk Bubble Matrix
   */
  function renderRiskMatrix(container, model, lang, onSelectInit) {
    if (!container) return;
    var interactive = typeof onSelectInit === 'function';
    var inits = model.initiatives || [];
    var W = 540, H = 290, padL = 50, padR = 24, padT = 24, padB = 44;
    var cw = W - padL - padR, ch = H - padT - padB;
    var maxD = Math.max(6, Math.max.apply(null, inits.map(function (i) { return i.totalDelayMonths; }).concat([6])));
    var maxV = Math.max(20, Math.max.apply(null, inits.map(function (i) { return i.targetValueM; }).concat([24])) * 1.12);
    function xp(d) { return padL + (d / maxD) * cw; }
    function yp(v) { return padT + ch - (v / maxV) * ch; }

    var svg = [svgOpen(W, H, lang === 'ar' ? 'مصفوفة القيمة ومخاطر التأخير' : 'Value vs Slippage Risk Bubble Matrix')];
    var escX = xp(2);
    svg.push('<rect x="' + escX.toFixed(1) + '" y="' + padT + '" width="' + (W - padR - escX).toFixed(1) + '" height="' + ch + '" fill="var(--s-danger-bg)" opacity="0.55"/>');
    svg.push('<line x1="' + escX.toFixed(1) + '" y1="' + padT + '" x2="' + escX.toFixed(1) + '" y2="' + (padT + ch) + '" stroke="var(--s-danger)" stroke-dasharray="4,3"/>');
    svg.push('<text x="' + (escX + 6).toFixed(1) + '" y="' + (padT + 16) + '" font-size="12" font-weight="700" fill="var(--s-danger)">' + esc(lang === 'ar' ? 'تصعيد (>شهران)' : 'Escalation (>2m)') + '</text>');

    for (var g = 0; g <= 3; g++) {
      var gv = (maxV / 3) * g, gy = yp(gv);
      svg.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--s-border)" stroke-dasharray="3,3"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="12" fill="var(--s-muted)">' + Math.round(gv) + '</text>');
    }
    var mUnit = lang === 'ar' ? 'ش' : 'm';
    for (var d = 0; d <= maxD; d += 2) svg.push('<text x="' + xp(d).toFixed(1) + '" y="' + (H - 16) + '" text-anchor="middle" font-size="12" fill="var(--s-muted)">' + d + mUnit + '</text>');

    inits.forEach(function (it) {
      var cx = xp(it.totalDelayMonths), cy = yp(it.targetValueM), rad = Math.max(9, Math.min(20, Math.sqrt(it.targetValueM) * 3.1));
      var col = it.simRag === 'Green' ? '#0D6E5B' : (it.simRag === 'Amber' ? '#B45309' : '#B91C1C'), nm = lang === 'ar' ? it.title_ar : it.title_en;
      var attr = interactive ? ' tabindex="0" role="button" style="cursor:pointer;"' : '';
      svg.push('<g class="risk-bubble" data-id="' + it.id + '" data-name="' + esc(nm) + '" data-val="' + it.targetValueM.toFixed(1) + '" data-delay="' + it.totalDelayMonths + '"' + attr + '>');
      svg.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + rad.toFixed(1) + '" fill="' + col + '" fill-opacity="0.86" stroke="#FFFFFF" stroke-width="2"/>');
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (cy + 4).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">' + it.id.replace('INIT-', '') + '</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');
    container.querySelectorAll('.risk-bubble').forEach(function (el) {
      if (interactive) {
        el.addEventListener('click', function () { hideTooltip(); onSelectInit(el.getAttribute('data-id')); });
        el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); hideTooltip(); onSelectInit(el.getAttribute('data-id')); } });
      }
      var lblTgt = lang === 'ar' ? 'المستهدف: ' : 'Target: SAR ';
      var lblDel = lang === 'ar' ? 'التأخير: ' : 'Delay: ';
      var lblMo = lang === 'ar' ? ' شهر' : ' mo';
      el.addEventListener('mouseenter', function (ev) { showTooltip(ev, '<strong>' + esc(el.getAttribute('data-id')) + ' · ' + esc(el.getAttribute('data-name')) + '</strong><br>' + lblTgt + esc(el.getAttribute('data-val')) + 'M · ' + lblDel + esc(el.getAttribute('data-delay')) + lblMo); });
      el.addEventListener('mousemove', moveTooltip); el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 5. 16-Directorate ADKAR Intensity Matrix
   */
  function renderAdkarMatrix(container, model, lang, onSelectRegion) {
    if (!container) return;
    var interactive = typeof onSelectRegion === 'function';
    var regs = (model.regions || []).slice(0, 16);
    var W = 580, H = 300, cols = 4, pad = 8, gap = 8;
    var tw = (W - pad * 2 - gap * (cols - 1)) / cols, th = (H - pad * 2 - gap * 3) / 4;
    var svg = [svgOpen(W, H, lang === 'ar' ? 'مصفوفة جاهزية ADKAR لـ 16 منطقة' : '16 Directorate ADKAR Intensity Matrix')];
    regs.forEach(function (reg, idx) {
      var r = Math.floor(idx / cols), c = idx % cols, x = pad + c * (tw + gap), y = pad + r * (th + gap);
      var col = reg.avgScore >= 75 ? '#0D6E5B' : (reg.avgScore >= 60 ? '#B45309' : '#B91C1C');
      var bg = reg.avgScore >= 75 ? 'var(--s-accent-bg)' : (reg.avgScore >= 60 ? 'var(--s-warning-bg)' : 'var(--s-danger-bg)');
      var nm = lang === 'ar' ? reg.name_ar : reg.name_en;
      if (nm.length > 12) nm = nm.slice(0, 11) + '…';
      var attr = interactive ? ' tabindex="0" role="button" style="cursor:pointer;"' : '';
      svg.push('<g class="adkar-tile" data-rid="' + reg.id + '" data-name="' + esc(lang === 'ar' ? reg.name_ar : reg.name_en) + '" data-score="' + reg.avgScore + '" data-blk="' + reg.blockingStage + '"' + attr + '>');
      svg.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + tw.toFixed(1) + '" height="' + th.toFixed(1) + '" rx="8" fill="' + bg + '" stroke="var(--s-border-strong)"/>');
      svg.push('<text x="' + (x + 8).toFixed(1) + '" y="' + (y + 20).toFixed(1) + '" font-size="12" font-weight="700" fill="var(--s-ink)">' + esc(nm) + '</text>');
      svg.push('<text x="' + (x + tw - 8).toFixed(1) + '" y="' + (y + 20).toFixed(1) + '" text-anchor="end" font-size="12" font-weight="700" fill="' + col + '">' + reg.avgScore + '</text>');
      svg.push('<rect x="' + (x + 8).toFixed(1) + '" y="' + (y + 30).toFixed(1) + '" width="' + (tw - 16).toFixed(1) + '" height="7" rx="3.5" fill="var(--s-surface)"/>');
      svg.push('<rect x="' + (x + 8).toFixed(1) + '" y="' + (y + 30).toFixed(1) + '" width="' + ((tw - 16) * (reg.avgScore / 100)).toFixed(1) + '" height="7" rx="3.5" fill="' + col + '"/>');
      svg.push('<text x="' + (x + 8).toFixed(1) + '" y="' + (y + 53).toFixed(1) + '" font-size="12" font-weight="600" fill="var(--s-muted)">' + esc(lang === 'ar' ? 'العائق: ' : 'Blk: ') + reg.blockingStage + ' (' + reg.blockingScore + ')</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');
    container.querySelectorAll('.adkar-tile').forEach(function (el) {
      if (interactive) {
        el.addEventListener('click', function () { hideTooltip(); onSelectRegion(el.getAttribute('data-rid')); });
        el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); hideTooltip(); onSelectRegion(el.getAttribute('data-rid')); } });
      }
      var avgLbl = lang === 'ar' ? 'متوسط ADKAR: ' : 'Avg ADKAR: ';
      var blkLbl = lang === 'ar' ? 'نقطة التعثر: ' : 'Blocking: ';
      el.addEventListener('mouseenter', function (ev) { showTooltip(ev, '<strong>' + esc(el.getAttribute('data-name')) + '</strong><br>' + avgLbl + esc(el.getAttribute('data-score')) + ' · ' + blkLbl + esc(el.getAttribute('data-blk'))); });
      el.addEventListener('mousemove', moveTooltip); el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 6. L0–L5 Stage-Gate Funnel
   */
  function renderFunnel(container, model, activeStage, lang, onSelectStage) {
    if (!container) return;
    var interactive = typeof onSelectStage === 'function';
    var gates = model.funnel.filter(function (b) { return b.stage !== 'L0'; });
    var maxT = Math.max(10, Math.max.apply(null, gates.map(function (g) { return g.targetM; })));
    var W = 540, H = 300, padL = 62, padR = 132, padT = 16, rowH = 54;
    var stageColors = { L1: 'var(--ch-muted-bar)', L2: '#92400E', L3: '#1D4ED8', L4: 'var(--ch-navy)', L5: '#0D6E5B' };

    var svg = [svgOpen(W, H, lang === 'ar' ? 'قمع بوابات التحقق' : 'Stage Gate Funnel')];
    gates.forEach(function (g, idx) {
      var y = padT + idx * rowH, isActive = activeStage === g.stage, barArea = W - padL - padR;
      var w = g.targetM > 0 ? Math.max(18, (g.targetM / maxT) * barArea) : 8, color = stageColors[g.stage] || 'var(--ch-navy)';
      var attr = interactive ? ' tabindex="0" role="button" style="cursor:pointer;"' : '';
      svg.push('<g class="funnel-row" data-stage="' + g.stage + '"' + attr + '>');
      svg.push('<rect x="6" y="' + y + '" width="' + (W - 12) + '" height="44" rx="8" fill="' + (isActive ? 'var(--s-surface-accent)' : 'transparent') + '" stroke="' + (isActive ? 'var(--s-brand)' : 'transparent') + '"/>');
      svg.push('<text x="18" y="' + (y + 27) + '" font-size="13" font-weight="700" fill="' + color + '">' + g.stage + '</text>');
      svg.push('<rect x="' + padL + '" y="' + (y + 10) + '" width="' + barArea + '" height="24" rx="6" fill="var(--s-surface-alt)"/>');
      svg.push('<rect class="fn-bar" x="' + padL + '" y="' + (y + 10) + '" width="' + w.toFixed(1) + '" height="24" rx="6" fill="' + color + '"/>');
      svg.push('<text x="' + (W - 14) + '" y="' + (y + 27) + '" text-anchor="end" font-size="12" font-weight="700" fill="var(--s-ink)">' + g.count + ' · ' + g.targetM.toFixed(1) + 'M</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');
    if (interactive) {
      container.querySelectorAll('.funnel-row').forEach(function (el) {
        el.addEventListener('click', function () { onSelectStage(el.getAttribute('data-stage')); });
        el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelectStage(el.getAttribute('data-stage')); } });
      });
    }
  }

  /**
   * 7. Live Dependency Cascade DAG
   */
  function renderDag(container, model, simState, lang, onSelectInit) {
    if (!container) return;
    var interactive = typeof onSelectInit === 'function';
    var inits = model.allInitiatives, byId = {};
    inits.forEach(function (i) { byId[i.id] = i; });
    var depth = {};
    function getDepth(id) {
      if (depth[id] !== undefined) return depth[id];
      var item = byId[id];
      if (!item || !item.dependencies || !item.dependencies.length) { depth[id] = 0; return 0; }
      var mp = 0; item.dependencies.forEach(function (d) { mp = Math.max(mp, getDepth(d) + 1); });
      depth[id] = mp; return mp;
    }
    inits.forEach(function (i) { getDepth(i.id); });
    var layers = {}, maxLayer = 0;
    inits.forEach(function (i) { var d = depth[i.id]; maxLayer = Math.max(maxLayer, d); layers[d] = layers[d] || []; layers[d].push(i); });

    var W = 820, H = 440, nodeW = 152, nodeH = 48, colGap = (W - 40 - nodeW) / Math.max(1, maxLayer), pos = {};
    for (var l = 0; l <= maxLayer; l++) {
      var arr = layers[l] || [], x = 20 + l * colGap, slotH = (H - 30) / Math.max(1, arr.length);
      arr.forEach(function (it, idx) { pos[it.id] = { x: x, y: 15 + idx * slotH + (slotH - nodeH) / 2 }; });
    }

    var idArrNorm = uid('arrowNorm'), idArrShock = uid('arrowShock');
    var svg = [svgOpen(W, H, lang === 'ar' ? 'شبكة تداعي الاعتماديات' : 'Dependency Cascade Graph')];
    svg.push('<defs><marker id="' + idArrNorm + '" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#94A3B8"/></marker><marker id="' + idArrShock + '" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#B91C1C"/></marker></defs>');
    inits.forEach(function (it) {
      (it.dependencies || []).forEach(function (depId) {
        if (!pos[depId] || !pos[it.id]) return;
        var p1 = pos[depId], p2 = pos[it.id], x1 = p1.x + nodeW, y1 = p1.y + nodeH / 2, x2 = p2.x - 4, y2 = p2.y + nodeH / 2;
        var cx1 = x1 + (x2 - x1) * 0.45, cx2 = x2 - (x2 - x1) * 0.45, sh = it.addedDelayMonths > 0 && byId[depId].addedDelayMonths > 0;
        svg.push('<path d="M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' C' + cx1.toFixed(1) + ',' + y1.toFixed(1) + ' ' + cx2.toFixed(1) + ',' + y2.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1) + '" fill="none" stroke="' + (sh ? '#B91C1C' : '#94A3B8') + '" stroke-width="' + (sh ? '2.5' : '1.4') + '" marker-end="url(#' + (sh ? idArrShock : idArrNorm) + ')"/>');
      });
    });
    var mUnit = lang === 'ar' ? 'ش' : 'm';
    inits.forEach(function (it) {
      var p = pos[it.id], isOrigin = simState.shockInitId === it.id && simState.extraDelayMonths > 0, isRippled = !isOrigin && it.addedDelayMonths > 0;
      var bg = 'var(--s-surface)', stroke = 'var(--s-border-strong)', strokeW = '1.3';
      if (isOrigin) { bg = 'var(--s-danger-bg)'; stroke = '#B91C1C'; strokeW = '2.6'; }
      else if (isRippled) { bg = 'var(--s-warning-bg)'; stroke = '#B45309'; strokeW = '2.2'; }
      else if (it.simRag === 'Red') stroke = '#EF4444';
      else if (it.simRag === 'Green') stroke = '#0D6E5B';
      var fullTitle = lang === 'ar' ? it.title_ar : it.title_en, shortTitle = fullTitle.length > 17 ? fullTitle.slice(0, 15) + '…' : fullTitle;
      var attr = interactive ? ' tabindex="0" role="button" style="cursor:pointer;"' : '';
      svg.push('<g class="' + (isOrigin ? 'dag-node dag-node-origin' : 'dag-node') + '" data-id="' + it.id + '" data-title="' + esc(fullTitle) + '" data-stage="' + it.stage + '" data-target="' + it.targetValueM.toFixed(1) + '" data-delay="' + it.totalDelayMonths + '" data-added="' + it.addedDelayMonths + '"' + attr + '>');
      svg.push('<rect x="' + p.x.toFixed(1) + '" y="' + p.y.toFixed(1) + '" width="' + nodeW + '" height="' + nodeH + '" rx="8" fill="' + bg + '" stroke="' + stroke + '" stroke-width="' + strokeW + '"/>');
      svg.push('<text x="' + (p.x + 8).toFixed(1) + '" y="' + (p.y + 18).toFixed(1) + '" font-size="12" font-weight="700" fill="var(--s-ink)">' + it.id + ' · ' + it.stage + '</text>');
      if (it.addedDelayMonths > 0) svg.push('<text x="' + (p.x + nodeW - 7).toFixed(1) + '" y="' + (p.y + 18).toFixed(1) + '" text-anchor="end" font-size="12" font-weight="700" fill="var(--s-danger)">+' + it.addedDelayMonths + mUnit + '</text>');
      else svg.push('<text x="' + (p.x + nodeW - 7).toFixed(1) + '" y="' + (p.y + 18).toFixed(1) + '" text-anchor="end" font-size="12" font-weight="600" fill="var(--s-muted)">' + it.targetValueM.toFixed(1) + 'M</text>');
      svg.push('<text x="' + (p.x + 8).toFixed(1) + '" y="' + (p.y + 37).toFixed(1) + '" font-size="12" fill="var(--s-muted)">' + esc(shortTitle) + '</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');
    container.querySelectorAll('.dag-node').forEach(function (el) {
      if (interactive) {
        el.addEventListener('click', function () { hideTooltip(); onSelectInit(el.getAttribute('data-id')); });
        el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); hideTooltip(); onSelectInit(el.getAttribute('data-id')); } });
      }
      el.addEventListener('mouseenter', function (ev) {
        var added = Number(el.getAttribute('data-added') || 0);
        var tgtL = lang === 'ar' ? 'المستهدف: ' : 'Target: SAR ';
        var delL = lang === 'ar' ? 'التأخير: ' : 'Delay: ';
        var moL = lang === 'ar' ? ' شهر' : ' mo';
        var casL = lang === 'ar' ? ' تداعي' : 'm cascade';
        showTooltip(ev, '<strong>' + esc(el.getAttribute('data-id')) + ' · ' + esc(el.getAttribute('data-stage')) + '</strong><br>' + esc(el.getAttribute('data-title')) + '<br>' + tgtL + esc(el.getAttribute('data-target')) + 'M · ' + delL + esc(el.getAttribute('data-delay')) + moL + (added > 0 ? ' (<strong>+' + added + casL + '</strong>)' : ''));
      });
      el.addEventListener('mousemove', moveTooltip); el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 8. 5x5 Risk Severity Heatmap
   */
  function renderHeatmap(container, raidItems, lang, selectedCell, onSelectCell) {
    if (!container) return;
    var interactive = typeof onSelectCell === 'function';
    var W = 380, H = 340, padL = 56, padT = 18, cell = 52, counts = {};
    raidItems.forEach(function (r) { var k = r.likelihood + '-' + r.impact; counts[k] = (counts[k] || 0) + 1; });
    var svg = [svgOpen(W, H, lang === 'ar' ? 'مصفوفة شدة المخاطر 5×5' : '5x5 Risk Heatmap')];
    for (var l = 5; l >= 1; l--) {
      var rowIdx = 5 - l, y = padT + rowIdx * (cell + 4);
      svg.push('<text x="' + (padL - 10) + '" y="' + (y + cell / 2 + 4) + '" text-anchor="end" font-size="12" font-weight="600" fill="var(--s-muted)">L' + l + '</text>');
      for (var imp = 1; imp <= 5; imp++) {
        var x = padL + (imp - 1) * (cell + 4), sev = l * imp, fill = 'var(--s-accent-bg)', textCol = 'var(--s-accent)';
        if (sev >= 15) { fill = 'var(--s-danger-bg)'; textCol = 'var(--s-danger)'; } else if (sev >= 8) { fill = 'var(--s-warning-bg)'; textCol = 'var(--s-warning)'; }
        var badgeCol = sev >= 15 ? '#B91C1C' : (sev >= 8 ? '#B45309' : '#0D6E5B');
        var key = l + '-' + imp, cnt = counts[key] || 0, isSel = selectedCell === key;
        var attr = interactive ? ' tabindex="0" role="button" style="cursor:pointer;"' : '';
        svg.push('<g class="heatmap-cell" data-cell="' + key + '"' + attr + '><rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="6" fill="' + fill + '" stroke="' + (isSel ? 'var(--s-ink)' : 'var(--s-border-strong)') + '" stroke-width="' + (isSel ? '2.5' : '1') + '"/>');
        if (cnt > 0) {
          svg.push('<circle cx="' + (x + cell / 2) + '" cy="' + (y + cell / 2) + '" r="14" fill="' + badgeCol + '"/>');
          svg.push('<text x="' + (x + cell / 2) + '" y="' + (y + cell / 2 + 4) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">' + cnt + '</text>');
        } else {
          svg.push('<text x="' + (x + cell - 6) + '" y="' + (y + cell - 7) + '" text-anchor="end" font-size="12" fill="' + textCol + '">' + sev + '</text>');
        }
        svg.push('</g>');
      }
    }
    for (var imp2 = 1; imp2 <= 5; imp2++) svg.push('<text x="' + (padL + (imp2 - 1) * (cell + 4) + cell / 2) + '" y="' + (padT + 5 * (cell + 4) + 16) + '" text-anchor="middle" font-size="12" font-weight="600" fill="var(--s-muted)">I' + imp2 + '</text>');
    svg.push('<text x="' + (padL + 136) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="12" font-weight="700" fill="var(--s-ink)">' + esc(lang === 'ar' ? 'الاحتمالية (L) مقابل الأثر (I)' : 'Likelihood (L) vs. Impact (I)') + '</text>');
    svg.push('</svg>');
    container.innerHTML = svg.join('');
    if (interactive) {
      container.querySelectorAll('.heatmap-cell').forEach(function (el) {
        el.addEventListener('click', function () { onSelectCell(el.getAttribute('data-cell')); });
        el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelectCell(el.getAttribute('data-cell')); } });
      });
    }
  }

  root.VROCharts = {
    renderSankey: renderSankey,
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
