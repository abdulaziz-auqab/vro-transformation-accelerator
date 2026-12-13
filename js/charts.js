(function (root) {
  'use strict';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  /**
   * 1. Value Realization Waterfall Bridge (SVG)
   */
  function renderWaterfall(container, model, lang) {
    var labels = root.VROI18n.t(lang, 'wfLabels');
    var steps = model.waterfall;
    var targetTotal = Math.max(1, model.kpis.targetTotalM || 186.5);
    var maxVal = Math.max(10, targetTotal * 1.12);

    var W = 740, H = 310;
    var padL = 48, padR = 20, padT = 32, padB = 64;
    var chartW = W - padL - padR;
    var chartH = H - padT - padB;
    var stepW = chartW / steps.length;
    var barW = Math.min(62, stepW * 0.62);

    function yPos(v) {
      return padT + chartH - (Math.max(0, v) / maxVal) * chartH;
    }

    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + ' ' + H + '" dir="ltr" style="direction:ltr;unicode-bidi:isolate;" role="img" aria-label="Value Realization Waterfall">');

    for (var g = 0; g <= 4; g++) {
      var gv = (maxVal / 4) * g;
      var gy = yPos(gv);
      svg.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="#E2E8F0" stroke-dasharray="3,3"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#64748B">' + Math.round(gv) + '</text>');
    }

    steps.forEach(function (st, idx) {
      var cx = padL + idx * stepW + stepW / 2;
      var x = cx - barW / 2;
      var topY = yPos(Math.max(st.start, st.end));
      var botY = yPos(Math.min(st.start, st.end));
      var h = Math.max(2, botY - topY);

      var fill = '#0B2545';
      if (st.type === 'delta') fill = '#B91C1C';
      else if (st.type === 'subtotal') fill = '#1E40AF';
      else if (st.type === 'final') fill = '#0D6E5B';

      if (idx > 0) {
        var prev = steps[idx - 1];
        var prevEndVal = prev.type === 'delta' ? prev.start : prev.end;
        var cy = yPos(prevEndVal);
        var prevX = padL + (idx - 1) * stepW + stepW / 2 + barW / 2;
        svg.push('<line x1="' + prevX.toFixed(1) + '" y1="' + cy.toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + cy.toFixed(1) + '" stroke="#94A3B8" stroke-dasharray="3,2"/>');
      }

      var pct = Math.round((Math.abs(st.value) / targetTotal) * 100);
      var lbl = labels[st.key] || st.key;
      svg.push('<g class="wf-group" tabindex="0" data-label="' + esc(lbl) + '" data-val="' + st.value.toFixed(1) + '" data-pct="' + pct + '" style="cursor:pointer;">');
      svg.push('<rect class="wf-bar" x="' + x.toFixed(1) + '" y="' + topY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="4" fill="' + fill + '"/>');

      var valLabel = st.value.toFixed(1) + 'M';
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (topY - 7).toFixed(1) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + fill + '">' + esc(valLabel) + '</text>');

      var words = lbl.split(' ');
      var line1 = words.slice(0, Math.ceil(words.length / 2)).join(' ');
      var line2 = words.slice(Math.ceil(words.length / 2)).join(' ');
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (H - 36) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#334155">' + esc(line1) + '</text>');
      if (line2) {
        svg.push('<text x="' + cx.toFixed(1) + '" y="' + (H - 22) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#334155">' + esc(line2) + '</text>');
      }
      svg.push('</g>');
    });

    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.wf-group').forEach(function (el) {
      el.addEventListener('mouseenter', function (ev) {
        showTooltip(ev, '<strong>' + esc(el.getAttribute('data-label')) + '</strong><br>SAR ' + esc(el.getAttribute('data-val')) + 'M (' + esc(el.getAttribute('data-pct')) + '% of target)');
      });
      el.addEventListener('mousemove', moveTooltip);
      el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 2. L0–L5 Stage-Gate Funnel (Interactive SVG)
   */
  function renderFunnel(container, model, activeStage, lang, onSelectStage) {
    var gates = model.funnel.filter(function (b) { return b.stage !== 'L0'; });
    var maxT = Math.max(10, Math.max.apply(null, gates.map(function (g) { return g.targetM; })));

    var W = 520, H = 310;
    var padL = 56, padR = 124, padT = 18, rowH = 54;

    var stageColors = {
      L1: '#64748B',
      L2: '#B45309',
      L3: '#1D4ED8',
      L4: '#0B2545',
      L5: '#0D6E5B'
    };

    var svg = ['<svg viewBox="0 0 ' + W + ' ' + H + '" dir="ltr" style="direction:ltr;unicode-bidi:isolate;" role="img" aria-label="Stage Gate Funnel">'];
    gates.forEach(function (g, idx) {
      var y = padT + idx * rowH;
      var isActive = activeStage === g.stage;
      var barArea = W - padL - padR;
      var w = g.targetM > 0 ? Math.max(18, (g.targetM / maxT) * barArea) : 8;
      var color = stageColors[g.stage] || '#0B2545';

      svg.push('<g class="funnel-row" tabindex="0" data-stage="' + g.stage + '" style="cursor:pointer;">');
      svg.push('<rect x="6" y="' + y + '" width="' + (W - 12) + '" height="44" rx="6" fill="' + (isActive ? '#EFF6FF' : 'transparent') + '" stroke="' + (isActive ? '#0B2545' : 'transparent') + '"/>');
      svg.push('<text x="16" y="' + (y + 27) + '" font-size="13" font-weight="700" fill="' + color + '">' + g.stage + '</text>');
      svg.push('<rect x="' + padL + '" y="' + (y + 10) + '" width="' + barArea + '" height="24" rx="5" fill="#F1F5F9"/>');
      svg.push('<rect class="fn-bar" x="' + padL + '" y="' + (y + 10) + '" width="' + w.toFixed(1) + '" height="24" rx="5" fill="' + color + '"/>');
      var labelRight = g.count + ' · SAR ' + g.targetM.toFixed(1) + 'M';
      svg.push('<text x="' + (W - 14) + '" y="' + (y + 27) + '" text-anchor="end" font-size="11.5" font-weight="700" fill="#0F172A">' + esc(labelRight) + '</text>');
      svg.push('</g>');
    });
    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.funnel-row').forEach(function (el) {
      el.addEventListener('click', function () {
        onSelectStage(el.getAttribute('data-stage'));
      });
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          onSelectStage(el.getAttribute('data-stage'));
        }
      });
    });
  }

  /**
   * 3. Live Dependency Cascade DAG (SVG)
   */
  function renderDag(container, model, simState, lang, onSelectInit) {
    var inits = model.allInitiatives;
    var byId = {};
    inits.forEach(function (i) { byId[i.id] = i; });

    var depth = {};
    function getDepth(id) {
      if (depth[id] !== undefined) return depth[id];
      var item = byId[id];
      if (!item || !item.dependencies || item.dependencies.length === 0) {
        depth[id] = 0;
        return 0;
      }
      var maxParent = 0;
      item.dependencies.forEach(function (d) {
        maxParent = Math.max(maxParent, getDepth(d) + 1);
      });
      depth[id] = maxParent;
      return maxParent;
    }
    inits.forEach(function (i) { getDepth(i.id); });

    var layers = {};
    var maxLayer = 0;
    inits.forEach(function (i) {
      var d = depth[i.id];
      maxLayer = Math.max(maxLayer, d);
      layers[d] = layers[d] || [];
      layers[d].push(i);
    });

    var W = 820, H = 430;
    var nodeW = 148, nodeH = 44;
    var colGap = (W - 40 - nodeW) / Math.max(1, maxLayer);
    var pos = {};

    for (var l = 0; l <= maxLayer; l++) {
      var arr = layers[l] || [];
      var x = 20 + l * colGap;
      var slotH = (H - 30) / Math.max(1, arr.length);
      arr.forEach(function (it, idx) {
        var y = 15 + idx * slotH + (slotH - nodeH) / 2;
        pos[it.id] = { x: x, y: y };
      });
    }

    var svg = ['<svg viewBox="0 0 ' + W + ' ' + H + '" dir="ltr" style="direction:ltr;unicode-bidi:isolate;" role="img" aria-label="Dependency Cascade Graph">'];
    svg.push('<defs><marker id="arrowNorm" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#94A3B8"/></marker><marker id="arrowShock" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#B91C1C"/></marker></defs>');

    inits.forEach(function (it) {
      (it.dependencies || []).forEach(function (depId) {
        if (!pos[depId] || !pos[it.id]) return;
        var p1 = pos[depId];
        var p2 = pos[it.id];
        var x1 = p1.x + nodeW;
        var y1 = p1.y + nodeH / 2;
        var x2 = p2.x - 4;
        var y2 = p2.y + nodeH / 2;
        var cx1 = x1 + (x2 - x1) * 0.45;
        var cx2 = x2 - (x2 - x1) * 0.45;
        var isShockedEdge = it.addedDelayMonths > 0 && byId[depId].addedDelayMonths > 0;
        svg.push('<path d="M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' C' + cx1.toFixed(1) + ',' + y1.toFixed(1) + ' ' + cx2.toFixed(1) + ',' + y2.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1) + '" fill="none" stroke="' + (isShockedEdge ? '#B91C1C' : '#CBD5E1') + '" stroke-width="' + (isShockedEdge ? '2.4' : '1.4') + '" marker-end="url(#' + (isShockedEdge ? 'arrowShock' : 'arrowNorm') + ')"/>');
      });
    });

    inits.forEach(function (it) {
      var p = pos[it.id];
      var isOrigin = simState.shockInitId === it.id && simState.extraDelayMonths > 0;
      var isRippled = !isOrigin && it.addedDelayMonths > 0;

      var bg = '#FFFFFF';
      var stroke = '#CBD5E1';
      var strokeW = '1.2';
      if (isOrigin) { bg = '#FEF2F2'; stroke = '#B91C1C'; strokeW = '2.6'; }
      else if (isRippled) { bg = '#FFFBEB'; stroke = '#B45309'; strokeW = '2.2'; }
      else if (it.simRag === 'Red') { stroke = '#EF4444'; }
      else if (it.simRag === 'Green') { stroke = '#0D6E5B'; }

      var fullTitle = lang === 'ar' ? it.title_ar : it.title_en;
      var shortTitle = fullTitle.length > 21 ? fullTitle.slice(0, 19) + '…' : fullTitle;
      var nodeCls = isOrigin ? 'dag-node dag-node-origin' : 'dag-node';

      svg.push('<g class="' + nodeCls + '" tabindex="0" data-id="' + it.id + '" data-title="' + esc(fullTitle) + '" data-stage="' + it.stage + '" data-target="' + it.targetValueM.toFixed(1) + '" data-delay="' + it.totalDelayMonths + '" data-added="' + it.addedDelayMonths + '" style="cursor:pointer;">');
      svg.push('<rect x="' + p.x.toFixed(1) + '" y="' + p.y.toFixed(1) + '" width="' + nodeW + '" height="' + nodeH + '" rx="7" fill="' + bg + '" stroke="' + stroke + '" stroke-width="' + strokeW + '"/>');
      svg.push('<text x="' + (p.x + 8).toFixed(1) + '" y="' + (p.y + 16).toFixed(1) + '" font-size="10.5" font-weight="700" fill="#0B2545">' + it.id + ' · ' + it.stage + '</text>');
      if (it.addedDelayMonths > 0) {
        svg.push('<text x="' + (p.x + nodeW - 7).toFixed(1) + '" y="' + (p.y + 16).toFixed(1) + '" text-anchor="end" font-size="10.5" font-weight="700" fill="#B91C1C">+' + it.addedDelayMonths + 'm</text>');
      } else {
        svg.push('<text x="' + (p.x + nodeW - 7).toFixed(1) + '" y="' + (p.y + 16).toFixed(1) + '" text-anchor="end" font-size="10" font-weight="600" fill="#64748B">' + it.targetValueM.toFixed(1) + 'M</text>');
      }
      svg.push('<text x="' + (p.x + 8).toFixed(1) + '" y="' + (p.y + 33).toFixed(1) + '" font-size="10.2" fill="#334155">' + esc(shortTitle) + '</text>');
      svg.push('</g>');
    });

    svg.push('</svg>');
    container.innerHTML = svg.join('');

    container.querySelectorAll('.dag-node').forEach(function (el) {
      el.addEventListener('click', function () {
        hideTooltip();
        onSelectInit(el.getAttribute('data-id'));
      });
      el.addEventListener('mouseenter', function (ev) {
        var added = Number(el.getAttribute('data-added') || 0);
        var tipHtml = '<strong>' + esc(el.getAttribute('data-id')) + ' · ' + esc(el.getAttribute('data-stage')) + '</strong><br>' +
          esc(el.getAttribute('data-title')) + '<br>Target: SAR ' + esc(el.getAttribute('data-target')) + 'M · Delay: ' + esc(el.getAttribute('data-delay')) + ' mo' +
          (added > 0 ? ' <strong style="color:#FCA5A5">(+' + added + 'm cascade)</strong>' : '');
        showTooltip(ev, tipHtml);
      });
      el.addEventListener('mousemove', moveTooltip);
      el.addEventListener('mouseleave', hideTooltip);
    });
  }

  /**
   * 4. 5x5 Risk Severity Heatmap (SVG)
   */
  function renderHeatmap(container, raidItems, lang, selectedCell, onSelectCell) {
    var W = 380, H = 330;
    var padL = 56, padT = 18, cell = 50;

    var counts = {};
    raidItems.forEach(function (r) {
      var k = r.likelihood + '-' + r.impact;
      counts[k] = (counts[k] || 0) + 1;
    });

    var svg = ['<svg viewBox="0 0 ' + W + ' ' + H + '" dir="ltr" style="direction:ltr;unicode-bidi:isolate;" role="img" aria-label="5x5 Risk Heatmap">'];

    for (var l = 5; l >= 1; l--) {
      var rowIdx = 5 - l;
      var y = padT + rowIdx * (cell + 4);
      svg.push('<text x="' + (padL - 10) + '" y="' + (y + cell / 2 + 4) + '" text-anchor="end" font-size="11" font-weight="600" fill="#475569">L' + l + '</text>');

      for (var imp = 1; imp <= 5; imp++) {
        var colIdx = imp - 1;
        var x = padL + colIdx * (cell + 4);
        var sev = l * imp;
        var fill = '#ECFDF5', textCol = '#0D6E5B';
        if (sev >= 15) { fill = '#FEE2E2'; textCol = '#B91C1C'; }
        else if (sev >= 8) { fill = '#FEF3C7'; textCol = '#B45309'; }

        var key = l + '-' + imp;
        var cnt = counts[key] || 0;
        var isSel = selectedCell === key;

        svg.push('<g class="heatmap-cell" tabindex="0" data-cell="' + key + '">');
        svg.push('<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="6" fill="' + fill + '" stroke="' + (isSel ? '#0B2545' : '#E2E8F0') + '" stroke-width="' + (isSel ? '2.5' : '1') + '"/>');
        if (cnt > 0) {
          svg.push('<circle cx="' + (x + cell / 2) + '" cy="' + (y + cell / 2) + '" r="13" fill="' + textCol + '"/>');
          svg.push('<text x="' + (x + cell / 2) + '" y="' + (y + cell / 2 + 4) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">' + cnt + '</text>');
        } else {
          svg.push('<text x="' + (x + cell - 6) + '" y="' + (y + cell - 6) + '" text-anchor="end" font-size="9" fill="#94A3B8">' + sev + '</text>');
        }
        svg.push('</g>');
      }
    }

    for (var imp2 = 1; imp2 <= 5; imp2++) {
      var ix = padL + (imp2 - 1) * (cell + 4) + cell / 2;
      svg.push('<text x="' + ix + '" y="' + (padT + 5 * (cell + 4) + 14) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#475569">I' + imp2 + '</text>');
    }
    var axisLbl = lang === 'ar' ? 'الاحتمالية (L) مقابل الأثر (I)' : 'Likelihood (L) vs. Impact (I)';
    svg.push('<text x="' + (padL + 132) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0B2545">' + esc(axisLbl) + '</text>');
    svg.push('</svg>');

    container.innerHTML = svg.join('');
    container.querySelectorAll('.heatmap-cell').forEach(function (el) {
      el.addEventListener('click', function () {
        onSelectCell(el.getAttribute('data-cell'));
      });
    });
  }

  root.VROCharts = {
    renderWaterfall: renderWaterfall,
    renderFunnel: renderFunnel,
    renderDag: renderDag,
    renderHeatmap: renderHeatmap
  };
}(typeof self !== 'undefined' ? self : this));
