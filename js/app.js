(function (root) {
  'use strict';

  var data = root.VRO_DATA;
  var Engine = root.VROEngine;
  var I18n = root.VROI18n;
  var Charts = root.VROCharts;

  var savedTheme = 'light';
  try { savedTheme = localStorage.getItem('vro_theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) {}

  var state = {
    lang: 'en',
    theme: savedTheme,
    horizonMonths: 12,
    viewMode: 'executive',
    tab: 'overview',
    presentIdx: 0,
    filters: { pillarId: 'ALL', stage: 'ALL', rag: 'ALL', search: '' },
    sim: { shockInitId: 'INIT-01', extraDelayMonths: 0, budgetVariancePct: 0, adkarShockPts: 0 },
    decisionOverrides: {},
    actionOverrides: {},
    actualOverrides: {},
    applyDecisionSim: false,
    govStatusFilter: 'ALL',
    sort: { key: 'id', dir: 'asc' },
    raidType: 'ALL',
    raidCell: null
  };

  function getSimState() {
    return Object.assign({}, state.sim, {
      decisionOverrides: state.decisionOverrides,
      actionOverrides: state.actionOverrides,
      actualOverrides: state.actualOverrides,
      applyDecisionSim: state.applyDecisionSim
    });
  }

  var REGION_COORDS = {
    R01: [24.64, 46.72], R02: [21.42, 39.83], R03: [21.55, 39.17], R04: [26.44, 50.10],
    R05: [25.37, 49.59], R06: [26.33, 43.97], R07: [24.47, 39.61], R08: [21.27, 40.42],
    R09: [18.22, 42.50], R10: [28.40, 36.57], R11: [27.52, 41.70], R12: [16.89, 42.56],
    R13: [17.54, 44.22], R14: [20.01, 41.47], R15: [29.98, 40.20], R16: [30.98, 41.02]
  };
  var CAMERAS = {
    orbital: { lat: 23.5, lon: 45.2, aimLat: 26.8, aimLon: 45.6, bearing: 196, tilt: 48, dist: 1.08, fov: 28 },
    riyadh: { lat: 24.1, lon: 46.6, aimLat: 24.9, aimLon: 46.8, bearing: 190, tilt: 42, dist: 0.56, fov: 24 },
    west: { lat: 21.8, lon: 39.5, aimLat: 23.8, aimLon: 39.9, bearing: 175, tilt: 46, dist: 0.72, fov: 26 }
  };
  var earthArt = null;
  var lastDotsSig = '';
  var activeKpiTweens = [];

  function buildArtDots(model) {
    return (model.regions || []).map(function (r) {
      var ll = REGION_COORDS[r.id] || [24.64, 46.72];
      var col = r.avgScore >= 75 ? '#34D399' : (r.avgScore >= 60 ? '#FBBF24' : '#EF4444');
      var glow = r.avgScore >= 75 ? 'rgba(52,211,153,0.8)' : (r.avgScore >= 60 ? 'rgba(251,191,36,0.8)' : 'rgba(239,68,68,0.85)');
      var nm = state.lang === 'ar' ? r.name_ar : r.name_en;
      return { id: r.id, lat: ll[0], lon: ll[1], color: col, glow: glow, label: nm + ' · ADKAR ' + r.avgScore, tag: nm + ' · ' + r.avgScore, pin: r.id === 'R01' || r.avgScore < 58 };
    });
  }

  function dotsSignature(dots) {
    return dots.map(function (d) { return d.id + ':' + d.tag + ':' + d.color + ':' + (d.pin ? 1 : 0); }).join('|');
  }

  function drawCommandArcs(proj, w, h) {
    var svg = document.getElementById('globeArcsSvg');
    if (!svg || !proj || !proj.length) return;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    var riyadh = proj.find(function (p) { return p.id === 'R01'; });
    if (!riyadh) { svg.innerHTML = ''; return; }
    var paths = ['<defs><filter id="arcGlow"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'];
    proj.forEach(function (pt) {
      if (pt.id === 'R01') return;
      var mx = (riyadh.x + pt.x) / 2, dist = Math.hypot(pt.x - riyadh.x, pt.y - riyadh.y);
      var my = Math.min(riyadh.y, pt.y) - Math.max(18, dist * 0.24);
      paths.push('<path d="M' + riyadh.x.toFixed(1) + ',' + riyadh.y.toFixed(1) + ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + pt.x.toFixed(1) + ',' + pt.y.toFixed(1) + '" fill="none" stroke="' + pt.color + '" stroke-opacity="0.58" stroke-width="1.6" stroke-dasharray="5,4" filter="url(#arcGlow)"/>');
    });
    svg.innerHTML = paths.join('');
  }

  function flyToRegion(rid) {
    var ll = REGION_COORDS[rid];
    if (earthArt && ll) {
      earthArt.set({ view: { lat: ll[0] - 1.2, lon: ll[1] - 0.1, aimLat: ll[0] + 0.6, aimLon: ll[1], bearing: 192, tilt: 44, dist: 0.65, fov: 24 } });
    }
  }

  function initEarthArt(model) {
    var host = document.getElementById('earthArtStage');
    if (!host || !root.EarthArt) return;
    var dots = buildArtDots(model);
    lastDotsSig = dotsSignature(dots);
    earthArt = root.EarthArt.create(host, {
      assets: 'assets/earth/',
      view: Object.assign({}, CAMERAS.orbital),
      sun: { az: 248, el: 22 },
      exaggeration: 6,
      exposure: 0.94,
      border: 0.9,
      parallax: true,
      dots: dots,
      onProject: drawCommandArcs,
      onDotClick: function (d) {
        if (!d) return;
        flyToRegion(d.id);
        openRegionDrawer(d.id);
      }
    });
    if (!earthArt || !earthArt.ok) earthArt = null;
  }

  function t(key) { return I18n.t(state.lang, key); }
  function esc(str) { return String(str == null ? '' : str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function field(obj, base) { return obj[base + '_' + state.lang] || obj[base + '_en'] || ''; }

  function applyTheme(th) {
    state.theme = th;
    document.documentElement.setAttribute('data-theme', th);
    try { localStorage.setItem('vro_theme', th); } catch (e) {}
    var btn = document.getElementById('btnThemeToggle');
    if (btn) btn.textContent = th === 'dark' ? t('themeLight') : t('themeDark');
  }

  function ragBadge(rag) {
    var cls = rag === 'Green' ? 'badge-green' : (rag === 'Amber' ? 'badge-amber' : 'badge-red');
    var label = rag === 'Green' ? t('ragGreen') : (rag === 'Amber' ? t('ragAmber') : t('ragRed'));
    return '<span class="badge ' + cls + '">' + esc(label) + '</span>';
  }
  function scoreChip(val) { return '<span class="score-chip num ' + (val >= 75 ? 'sc-hi' : (val >= 58 ? 'sc-mid' : 'sc-lo')) + '">' + val + '</span>'; }

  function raidTypeLabel(type) {
    if (type === 'Risk') return t('raidRisk');
    if (type === 'Issue') return t('raidIssue');
    if (type === 'Dependency') return t('raidDep');
    if (type === 'Assumption') return t('raidAssump');
    return type;
  }

  function sparkSvg(vals, strokeCol) {
    var w = 140, h = 26, maxV = Math.max.apply(null, vals) || 1, minV = Math.min.apply(null, vals), span = Math.max(0.1, maxV - minV);
    var d = vals.map(function (v, idx) {
      var x = (idx / Math.max(1, vals.length - 1)) * (w - 4) + 2, y = h - 3 - ((v - minV) / span) * (h - 6);
      return (idx === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    return '<svg class="kpi-spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><path d="' + d + ' L' + (w - 2) + ',' + (h - 2) + ' L2,' + (h - 2) + ' Z" fill="' + strokeCol + '" fill-opacity="0.14"/><path d="' + d + '" fill="none" stroke="' + strokeCol + '" stroke-width="2" stroke-linecap="round"/></svg>';
  }

  function populateStaticControls() {
    var pSel = document.getElementById('filterPillar'), pPrev = state.filters.pillarId;
    pSel.innerHTML = '<option value="ALL">' + esc(t('allPillars')) + '</option>' + data.pillars.map(function (p) { return '<option value="' + p.id + '">' + esc(p.id + ' · ' + field(p, 'name')) + '</option>'; }).join('');
    pSel.value = pPrev;
    var sSel = document.getElementById('filterStage'), sPrev = state.filters.stage;
    sSel.innerHTML = '<option value="ALL">' + esc(t('allStages')) + '</option>' + ['L1', 'L2', 'L3', 'L4', 'L5'].map(function (st) { return '<option value="' + st + '">' + st + '</option>'; }).join('');
    sSel.value = sPrev;
    var rSel = document.getElementById('filterRag'), rPrev = state.filters.rag;
    rSel.innerHTML = '<option value="ALL">' + esc(t('allRag')) + '</option><option value="Green">' + esc(t('ragGreen')) + '</option><option value="Amber">' + esc(t('ragAmber')) + '</option><option value="Red">' + esc(t('ragRed')) + '</option>';
    rSel.value = rPrev;
    var simSel = document.getElementById('simInitSelect'), simPrev = state.sim.shockInitId;
    simSel.innerHTML = data.initiatives.map(function (i) { return '<option value="' + i.id + '">' + esc(i.id + ' — ' + field(i, 'title')) + '</option>'; }).join('');
    simSel.value = simPrev || 'INIT-01';
  }

  function applyTranslations() {
    document.documentElement.lang = state.lang;
    document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
    document.getElementById('appTitle').textContent = field(data.meta, 'title');
    document.getElementById('appSubtitle').textContent = field(data.meta, 'subtitle');
    document.getElementById('syntheticBadge').textContent = t('syntheticBadge');
    document.getElementById('btnLangToggle').textContent = t('btnLang');
    document.getElementById('btnThemeToggle').textContent = state.theme === 'dark' ? t('themeLight') : t('themeDark');
    var asOf = (data.meta && data.meta.asOfDate) || '2026-12-23';
    document.getElementById('trustUpdated').textContent = state.lang === 'ar' ? ('آخر تحديث: ' + asOf) : ('Last updated: ' + asOf);
    document.getElementById('trustSource').textContent = state.lang === 'ar' ? 'المصدر: بيانات محاكاة استرشادية (15 مبادرة · 16 منطقة)' : 'Source: Illustrative / Synthetic KSA Dataset (15 Initiatives · 16 Directorates)';
    document.getElementById('trustCadence').textContent = state.lang === 'ar' ? 'الدورية: أسبوعي للجنة التوجيهية · بوابات L0–L5' : 'Cadence: Weekly SteerCo · L0–L5 Governance';
    document.getElementById('btnExportCsv').textContent = state.lang === 'ar' ? 'تنزيل CSV' : 'Download CSV';
    document.getElementById('footerDisclaimer').textContent = field(data.meta, 'disclaimer');
    document.getElementById('filterSearch').placeholder = state.lang === 'ar' ? 'ابحث مثل INIT-01 أو ADKAR...' : 'Search INIT-01, ADKAR, Spend...';
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var txt = t(el.getAttribute('data-i18n'));
      if (typeof txt === 'string') el.textContent = txt;
    });
    populateStaticControls();
  }

  function killKpiTweens() {
    while (activeKpiTweens.length) {
      var tw = activeKpiTweens.pop();
      if (tw && tw.kill) tw.kill();
    }
  }

  function renderKpis(model, animate) {
    killKpiTweens();
    var k = model.kpis;
    var sarUnit = t('unitSar');
    var qPeriod = t('kpiPeriodQ4');
    var cards = [
      { label: t('kpiTarget'), unit: sarUnit, num: k.targetTotalM.toFixed(1) + 'M', raw: k.targetTotalM, cls: '', sub: t('kpiTargetSub'), right: k.count + (state.lang === 'ar' ? ' مبادرة' : ' init.'), spark: [120, 142, 158, 171, 180, k.targetTotalM], col: '#1D4ED8' },
      { label: t('kpiCommitted'), unit: sarUnit, num: k.l3TotalM.toFixed(1) + 'M', raw: k.l3TotalM, cls: '', sub: t('kpiCommittedSub'), right: (k.targetTotalM ? Math.round((k.l3TotalM / k.targetTotalM) * 100) : 0) + '%', spark: [88, 102, 118, 130, 142, k.l3TotalM], col: '#3B82F6' },
      { label: t('kpiRunRate'), unit: sarUnit, num: k.l4TotalM.toFixed(1) + 'M', raw: k.l4TotalM, cls: model.isSimActive ? 'amber' : '', sub: t('kpiRunRateSub'), right: k.runRateCoveragePct + '%', spark: [40, 62, 79, 95, 110, k.l4TotalM], col: model.isSimActive ? '#B45309' : '#1D4ED8' },
      { label: t('kpiAudited'), unit: sarUnit, num: k.l5TotalM.toFixed(1) + 'M', raw: k.l5TotalM, cls: 'emerald', sub: t('kpiAuditedSub'), right: k.realizationRatePct + '%', spark: [15, 22, 31, 42, 51, k.l5TotalM], col: '#0D6E5B' },
      { label: t('kpiRisk'), unit: sarUnit, num: k.simValueAtRiskM.toFixed(1) + 'M', raw: k.simValueAtRiskM, cls: k.simValueAtRiskM > 22 ? 'crimson' : 'amber', sub: t('kpiRiskSub'), right: t('roiPrefix') + ' ' + k.portfolioRoi.toFixed(2) + 'x', spark: [14, 15, 18, 16, 17, k.simValueAtRiskM], col: '#B91C1C' }
    ];
    document.getElementById('kpiGrid').innerHTML = cards.map(function (c, i) {
      return '<article class="kpi-card"><div class="kpi-top"><span class="kpi-label">' + esc(c.label) + '</span><span class="kpi-period">' + esc(qPeriod) + '</span></div><div class="kpi-val-row"><span class="kpi-unit">' + esc(c.unit) + '</span><span class="kpi-num num ' + c.cls + '" data-target-val="' + c.raw.toFixed(1) + '" id="kpiNum' + i + '">' + esc(c.num) + '</span></div>' + sparkSvg(c.spark, c.col) + '<div class="kpi-sub"><span>' + esc(c.sub) + '</span><strong class="num">' + esc(c.right) + '</strong></div></article>';
    }).join('');

    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (animate && root.gsap && !reduced) {
      cards.forEach(function (c, i) {
        var el = document.getElementById('kpiNum' + i);
        if (!el) return;
        var obj = { v: Math.max(0, c.raw * 0.85) };
        activeKpiTweens.push(root.gsap.to(obj, { v: c.raw, duration: 0.45, ease: 'power2.out', onUpdate: function () { el.textContent = obj.v.toFixed(1) + 'M'; } }));
      });
    }
  }

  function renderOverviewTable(model) {
    var topRows = model.initiatives.slice().sort(function (a, b) { return b.targetValueM - a.targetValueM; }).slice(0, 8);
    var bodyHtml = topRows.length
      ? topRows.map(function (it) {
          var pct = Math.min(100, Math.round((it.simL5AuditedM / Math.max(0.1, it.targetValueM)) * 100));
          return '<tr class="ov-row" data-id="' + it.id + '" style="cursor:pointer;"><td class="num"><strong>' + it.id + '</strong></td><td><strong>' + esc(field(it, 'title')) + '</strong></td><td><span class="badge badge-navy">' + it.stage + '</span></td><td class="num">' + it.targetValueM.toFixed(1) + 'M</td><td class="num">' + it.simL4RunRateM.toFixed(1) + 'M</td><td><div class="meter-track"><div class="meter-fill" style="width:' + pct + '%;"></div></div><span class="num">' + pct + '%</span></td><td class="num">' + it.totalDelayMonths + ' ' + t('monthsShort') + '</td><td>' + ragBadge(it.simRag) + '</td></tr>';
        }).join('')
      : '<tr><td colspan="8" class="empty-state-cell">' + esc(t('emptyState')) + '</td></tr>';
    document.getElementById('overviewTable').innerHTML =
      '<table><thead><tr><th>' + esc(t('colId')) + '</th><th>' + esc(t('colInitiative')) + '</th><th>' + esc(t('colStage')) + '</th><th>' + esc(t('colTarget')) + '</th><th>' + esc(t('colL4')) + '</th><th>' + esc(t('colL5Prog')) + '</th><th>' + esc(t('colDelay')) + '</th><th>' + esc(t('colRag')) + '</th></tr></thead><tbody>' +
      bodyHtml + '</tbody></table>';
    document.querySelectorAll('.ov-row').forEach(function (el) { el.addEventListener('click', function () { openDrawer(el.getAttribute('data-id')); }); });

    var csvLines = ['ID,Title,Pillar,Stage,Target_SAR_M,L4_RunRate_M,L5_Audited_M,Delay_Mo,ADKAR,RAG'];
    model.initiatives.forEach(function (it) { csvLines.push([it.id, '"' + it.title_en.replace(/"/g, '""') + '"', it.pillarId, it.stage, it.targetValueM.toFixed(1), it.simL4RunRateM.toFixed(1), it.simL5AuditedM.toFixed(1), it.totalDelayMonths, Math.round(it.simAdkarAvg), it.simRag].join(',')); });
    document.getElementById('btnExportCsv').setAttribute('href', 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvLines.join('\n')));
  }

  function renderValueTree(model) {
    var container = document.getElementById('valueTree');
    container.innerHTML = model.pillars.map(function (p) {
      var itemsHtml = p.initiatives.length
        ? p.initiatives.map(function (it) {
            return '<div class="pillar-init-item" data-id="' + it.id + '"><div class="pillar-init-top"><span>' + it.id + ' · ' + it.stage + '</span>' + ragBadge(it.simRag) + '</div><div class="pillar-init-name">' + esc(field(it, 'title')) + '</div><div class="pillar-init-meta"><span class="num">' + it.targetValueM.toFixed(1) + 'M</span><span class="num">L4: ' + it.simL4RunRateM.toFixed(1) + 'M</span></div></div>';
          }).join('')
        : '<div style="font-size:var(--p-fs-xs);color:var(--s-muted);padding:8px;">' + esc(t('emptyState')) + '</div>';
      return '<div class="pillar-col"><div class="pillar-col-head"><div class="pillar-col-title">' + esc(p.id + ' · ' + field(p, 'name')) + '</div><div class="pillar-col-val num">' + p.targetM.toFixed(1) + 'M</div></div><div style="font-size:var(--p-fs-xs);color:var(--s-muted);margin-bottom:4px;">' + esc(field(p, 'strategicObjective')) + '</div>' + itemsHtml + '</div>';
    }).join('');
    container.querySelectorAll('.pillar-init-item').forEach(function (el) { el.addEventListener('click', function () { openDrawer(el.getAttribute('data-id')); }); });
  }

  function renderPortfolioTable(model) {
    var rows = model.initiatives.slice().sort(function (a, b) {
      var k = state.sort.key, va = k === 'title' ? field(a, 'title') : a[k], vb = k === 'title' ? field(b, 'title') : b[k];
      if (typeof va === 'number' && typeof vb === 'number') return state.sort.dir === 'asc' ? va - vb : vb - va;
      return state.sort.dir === 'asc' ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
    });
    document.querySelectorAll('#portfolioTable th[data-sort]').forEach(function (th) {
      var k = th.getAttribute('data-sort');
      th.setAttribute('aria-sort', state.sort.key === k ? (state.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
    });
    document.getElementById('portfolioBody').innerHTML = rows.length
      ? rows.map(function (it) {
          var delayStr = it.totalDelayMonths + ' ' + t('monthsShort') + (it.addedDelayMonths > 0 ? ' (+' + it.addedDelayMonths + ')' : '');
          return '<tr><td class="num"><strong>' + it.id + '</strong></td><td><strong>' + esc(field(it, 'title')) + '</strong><br><span style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + esc(field(it, 'owner')) + '</span></td><td class="num">' + it.pillarId + '</td><td><span class="badge badge-navy">' + it.stage + '</span></td><td class="num">' + it.targetValueM.toFixed(1) + 'M</td><td class="num">' + it.simL4RunRateM.toFixed(1) + 'M</td><td class="num">' + it.simL5AuditedM.toFixed(1) + 'M</td><td class="num">' + esc(delayStr) + '</td><td>' + scoreChip(Math.round(it.simAdkarAvg)) + '</td><td>' + ragBadge(it.simRag) + '</td><td><button type="button" class="btn btn-ghost btn-sm inspect-btn" data-id="' + it.id + '">' + esc(t('inspectBtn')) + '</button></td></tr>';
        }).join('')
      : '<tr><td colspan="11" class="empty-state-cell">' + esc(t('emptyState')) + '</td></tr>';
    document.querySelectorAll('.inspect-btn').forEach(function (btn) { btn.addEventListener('click', function () { openDrawer(btn.getAttribute('data-id')); }); });
  }

  function statusLabel(st) {
    if (st === 'Pending Decision') return t('decStatusPending');
    if (st === 'Approved') return t('decStatusApproved');
    if (st === 'Deferred') return t('decStatusDeferred');
    if (st === 'Escalated') return t('statusEscalated');
    if (st === 'Overdue') return t('statusOverdue');
    if (st === 'At Risk') return t('statusAtRisk');
    if (st === 'In Progress') return t('statusInProgress');
    if (st === 'Closed') return t('statusClosed');
    if (st === 'Mitigating') return t('statusMitigating');
    if (st === 'Open') return t('statusOpen');
    return st;
  }

  function statusBadgeCls(st) {
    if (st === 'Approved' || st === 'Closed') return 'badge-green';
    if (st === 'Overdue' || st === 'Escalated') return 'badge-red';
    if (st === 'Deferred' || st === 'At Risk' || st === 'Pending Decision' || st === 'Mitigating') return 'badge-amber';
    return 'badge-navy';
  }

  function decisionStatusOptionsHtml(current) {
    var vals = [
      ['Pending Decision', t('decStatusPending')],
      ['Approved', t('decStatusApproved')],
      ['Deferred', t('decStatusDeferred')],
      ['Escalated', t('decStatusEscalated')]
    ];
    return vals.map(function (pair) {
      return '<option value="' + pair[0] + '"' + (current === pair[0] ? ' selected' : '') + '>' + esc(pair[1]) + '</option>';
    }).join('');
  }

  function applyViewMode() {
    var isExec = state.viewMode === 'executive';
    var execEl = document.getElementById('executiveCockpit');
    var opsEl = document.getElementById('operationalWorkspace');
    var bExec = document.getElementById('btnModeExec');
    var bOps = document.getElementById('btnModeOps');
    var hint = document.getElementById('viewModeHint');
    if (execEl) execEl.hidden = !isExec;
    if (opsEl) opsEl.hidden = isExec;
    if (bExec) { bExec.classList.toggle('active', isExec); bExec.setAttribute('aria-pressed', isExec ? 'true' : 'false'); }
    if (bOps) { bOps.classList.toggle('active', !isExec); bOps.setAttribute('aria-pressed', !isExec ? 'true' : 'false'); }
    if (hint) hint.textContent = isExec ? t('modeHintExec') : t('modeHintOps');
  }

  function openOperationalTab(tabName) {
    state.viewMode = 'operational';
    state.tab = tabName;
    applyViewMode();
    document.querySelectorAll('.tab-btn').forEach(function (b) {
      var act = b.getAttribute('data-tab') === tabName;
      b.classList.toggle('active', act);
      b.setAttribute('aria-selected', act ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      var act = p.id === 'tab-' + tabName;
      p.classList.toggle('active', act);
      if (act && root.VROMotion) root.VROMotion.animateTabSwitch(p);
    });
    var opsEl = document.getElementById('operationalWorkspace');
    if (opsEl && opsEl.scrollIntoView) opsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function signedNum(n, dec, suffix) {
    var v = Number(n || 0);
    return (v > 0 ? '+' : '') + v.toFixed(dec) + (suffix || '');
  }

  function verdictMeta(verdict) {
    if (verdict === 'Exceeded') return { cls: 'badge-green', label: t('effVerdictExceeded') };
    if (verdict === 'On Track') return { cls: 'badge-navy', label: t('effVerdictOnTrack') };
    return { cls: 'badge-red', label: t('effVerdictUnder') };
  }

  function renderDecisionSimBar(model) {
    var bar = document.getElementById('execDecisionSimBar');
    if (!bar) return;
    var imp = model.decisionImpact;
    if (!imp) return;
    var sarUnit = t('unitSar');
    var finCls = imp.selectedFinancialDeltaM > 0 ? 'pos' : (imp.selectedFinancialDeltaM < 0 ? 'neg' : '');
    var schedCls = imp.selectedScheduleDeltaMonths < 0 ? 'pos' : (imp.selectedScheduleDeltaMonths > 0 ? 'neg' : '');
    var stratCls = imp.selectedStrategicDeltaPts > 0 ? 'pos' : (imp.selectedStrategicDeltaPts < 0 ? 'neg' : '');
    var l4Cls = imp.projectedL4TotalM >= imp.baseL4TotalM ? 'pos' : 'neg';
    var moUnit = state.lang === 'ar' ? ' ش' : ' mo';
    var ptUnit = state.lang === 'ar' ? ' ن' : ' pts';
    bar.classList.toggle('applied', !!imp.applied);
    bar.innerHTML =
      '<div class="decision-sim-head">' +
        '<div><h3>' + esc(t('decSimTitle')) + (imp.applied ? ' <span class="badge badge-green">' + esc(t('decSimAppliedBadge')) + '</span>' : '') + '</h3><p>' + esc(t('decSimSub')) + '</p></div>' +
        '<div class="decision-sim-actions">' +
          '<button type="button" class="btn btn-sm ' + (imp.applied ? 'btn-primary' : 'btn-ghost') + '" id="btnToggleDecSim" aria-pressed="' + (imp.applied ? 'true' : 'false') + '">' + esc(t('decSimApplyCharts')) + '</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="btnResetDecOptions">' + esc(t('decSimResetOptions')) + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="sim-delta-grid">' +
        '<div class="sim-delta-tile"><span>' + esc(t('decSimFinancial')) + '</span><strong class="num ' + finCls + '">' + esc(sarUnit) + ' ' + signedNum(imp.selectedFinancialDeltaM, 2, 'M') + '</strong><small>' + esc(t('decSimNetBenefit')) + ': ' + esc(sarUnit) + ' ' + signedNum(imp.selectedNetFinancialM, 2, 'M') + '</small></div>' +
        '<div class="sim-delta-tile"><span>' + esc(t('decSimSchedule')) + '</span><strong class="num ' + schedCls + '">' + signedNum(imp.selectedScheduleDeltaMonths, 1, moUnit) + '</strong><small>' + esc(t('decCost')) + ': ' + esc(sarUnit) + ' ' + imp.selectedCostM.toFixed(2) + 'M</small></div>' +
        '<div class="sim-delta-tile"><span>' + esc(t('decSimStrategic')) + '</span><strong class="num ' + stratCls + '">' + signedNum(imp.selectedStrategicDeltaPts, 1, ptUnit) + '</strong><small>' + esc(t('decSimConfidence')) + ': ' + imp.avgConfidencePct + '%</small></div>' +
        '<div class="sim-delta-tile"><span>' + esc(t('decSimProjectedL4')) + '</span><strong class="num ' + l4Cls + '">' + esc(sarUnit) + ' ' + imp.projectedL4TotalM.toFixed(1) + 'M</strong><small>' + esc(imp.baseL4TotalM.toFixed(1) + 'M → ' + imp.projectedL4TotalM.toFixed(1) + 'M') + '</small></div>' +
        '<div class="sim-delta-tile"><span>' + esc(t('decSimProjectedRoi')) + '</span><strong class="num">' + imp.projectedRoi.toFixed(2) + 'x</strong><small>ADKAR: ' + imp.projectedAdkar.toFixed(1) + ' · VaR: ' + imp.projectedValueAtRiskM.toFixed(1) + 'M</small></div>' +
      '</div>';
  }

  function renderEffectivenessBlock(stripEl, tableEl, badgeEl, model, showLessons) {
    if (!stripEl || !tableEl) return;
    var eff = model.decisionEffectiveness;
    if (!eff) return;
    var sarUnit = t('unitSar');
    var moUnit = state.lang === 'ar' ? ' ش' : ' mo';
    var ptUnit = state.lang === 'ar' ? ' ن' : ' pts';
    if (badgeEl) {
      badgeEl.textContent = eff.evaluatedCount + ' ' + t('effEvaluated') + ' · ' + eff.avgEffectivenessPct.toFixed(1) + '%';
      badgeEl.className = 'badge num ' + (eff.avgEffectivenessPct >= 95 ? 'badge-green' : (eff.avgEffectivenessPct >= 85 ? 'badge-navy' : 'badge-amber'));
    }
    var fvCls = eff.totalFinancialVarianceM >= 0 ? 'pos' : 'neg';
    var svCls = eff.avgScheduleVarianceMonths <= 0 ? 'pos' : 'neg';
    var stvCls = eff.avgStrategicVariancePts >= 0 ? 'pos' : 'neg';
    stripEl.innerHTML =
      '<div class="eff-kpi-tile"><span>' + esc(t('effScore')) + '</span><strong class="num ' + (eff.avgEffectivenessPct >= 90 ? 'pos' : '') + '">' + eff.avgEffectivenessPct.toFixed(1) + '%</strong></div>' +
      '<div class="eff-kpi-tile"><span>' + esc(t('effRealizedTotal')) + '</span><strong class="num ' + fvCls + '">' + eff.totalActualFinancialM.toFixed(2) + ' / ' + eff.totalExpectedFinancialM.toFixed(2) + '</strong></div>' +
      '<div class="eff-kpi-tile"><span>' + esc(t('effSchedVar')) + '</span><strong class="num ' + svCls + '">' + signedNum(eff.avgScheduleVarianceMonths, 1, moUnit) + '</strong></div>' +
      '<div class="eff-kpi-tile"><span>' + esc(t('effStratVar')) + '</span><strong class="num ' + stvCls + '">' + signedNum(eff.avgStrategicVariancePts, 1, ptUnit) + '</strong></div>';

    var headerCols = '<th>' + esc(t('effColDecision')) + '</th><th>' + esc(t('effColFin')) + '</th><th>' + esc(t('effColSched')) + '</th><th>' + esc(t('effColStrat')) + '</th><th>' + esc(t('effColScore')) + '</th><th>' + esc(t('effColVerdict')) + '</th>' + (showLessons ? '<th>' + esc(t('effLessons')) + '</th>' : '');
    var rowsHtml = (eff.items || []).map(function (it) {
      var vm = verdictMeta(it.verdict);
      var maxAbs = Math.max(Math.abs(it.expectedFinancialM), Math.abs(it.actualFinancialM), 0.1);
      var expW = Math.min(100, Math.round((Math.abs(it.expectedFinancialM) / maxAbs) * 100));
      var actW = Math.min(100, Math.round((Math.abs(it.actualFinancialM) / maxAbs) * 100));
      var srcLbl = it.source === 'Approved' ? t('effSourceApproved') : t('effSourceReview');
      var revDate = (state.lang === 'ar' && it.reviewDate_ar) ? it.reviewDate_ar : (it.reviewDate || '');
      var fv = it.financialVarianceM >= 0 ? 'var(--s-accent)' : 'var(--s-danger)';
      var sv = it.scheduleVarianceMonths <= 0 ? 'var(--s-accent)' : 'var(--s-danger)';
      var stv = it.strategicVariancePts >= 0 ? 'var(--s-accent)' : 'var(--s-danger)';
      return '<tr>' +
        '<td><div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:3px;"><span class="badge badge-navy num">' + esc(it.id) + '</span><span class="chain-pill num">' + esc(it.initiativeId) + '</span><span class="badge ' + (it.source === 'Approved' ? 'badge-green' : 'badge-slate') + '">' + esc(srcLbl) + '</span></div><strong>' + esc(field(it, 'title')) + '</strong><div style="font-size:11px;color:var(--s-muted);">' + esc(field(it, 'selectedOption')) + ' · ' + esc(revDate) + '</div></td>' +
        '<td><div class="eff-dual-bars"><div class="eff-bar-row"><span style="width:24px;">' + esc(state.lang === 'ar' ? 'م' : 'E') + '</span><div class="eff-bar-track"><div class="eff-bar-exp" style="width:' + expW + '%;"></div></div><span class="num">' + it.expectedFinancialM.toFixed(2) + '</span></div><div class="eff-bar-row"><span style="width:24px;">' + esc(state.lang === 'ar' ? 'ف' : 'A') + '</span><div class="eff-bar-track"><div class="eff-bar-act' + (it.financialVarianceM < 0 ? ' under' : '') + '" style="width:' + actW + '%;"></div></div><strong class="num" style="color:' + fv + ';">' + it.actualFinancialM.toFixed(2) + '</strong></div></div><div class="num" style="font-size:11px;color:' + fv + ';margin-top:2px;">' + esc(t('effVariance')) + ': ' + signedNum(it.financialVarianceM, 2, ' ' + sarUnit + 'M') + '</div></td>' +
        '<td class="num" style="font-size:var(--p-fs-xs);"><div>' + esc(t('effExpected')) + ': ' + signedNum(it.expectedScheduleMonths, 1, '') + '</div><div>' + esc(t('effActual')) + ': <strong style="color:' + sv + ';">' + signedNum(it.actualScheduleMonths, 1, '') + '</strong></div><div style="font-size:11px;color:' + sv + ';">' + signedNum(it.scheduleVarianceMonths, 1, moUnit) + '</div></td>' +
        '<td class="num" style="font-size:var(--p-fs-xs);"><div>' + esc(t('effExpected')) + ': ' + signedNum(it.expectedStrategicPts, 1, '') + '</div><div>' + esc(t('effActual')) + ': <strong style="color:' + stv + ';">' + signedNum(it.actualStrategicPts, 1, '') + '</strong></div><div style="font-size:11px;color:' + stv + ';">' + signedNum(it.strategicVariancePts, 1, ptUnit) + '</div></td>' +
        '<td class="num"><strong style="font-size:var(--p-fs-md);color:' + (it.effectivenessPct >= 85 ? 'var(--s-accent)' : 'var(--s-danger)') + ';">' + it.effectivenessPct.toFixed(1) + '%</strong></td>' +
        '<td><span class="badge ' + vm.cls + '">' + esc(vm.label) + '</span></td>' +
        (showLessons ? '<td style="font-size:var(--p-fs-xs);max-width:240px;color:var(--s-muted);">' + esc(field(it, 'lessons')) + '</td>' : '') +
      '</tr>';
    }).join('');
    tableEl.innerHTML = '<table><thead><tr>' + headerCols + '</tr></thead><tbody>' + (rowsHtml || '<tr><td colspan="' + (showLessons ? 7 : 6) + '" class="empty-state-cell">' + esc(t('emptyState')) + '</td></tr>') + '</tbody></table>';
  }

  function renderExecutiveCockpit(model) {
    var strip = document.getElementById('execStatusStrip');
    var grid = document.getElementById('execDecisionsGrid');
    var badge = document.getElementById('execDecisionsBadge');
    if (!strip || !grid) return;
    var k = model.kpis;
    var sarUnit = t('unitSar');
    var isAr = state.lang === 'ar';

    strip.innerHTML =
      '<article class="exec-stat-card">' +
        '<div class="exec-stat-head"><span>' + esc(t('execStatusTitle')) + '</span><span class="badge badge-green num">' + k.runRateCoveragePct + '% L4</span></div>' +
        '<div class="exec-stat-value emerald num">' + esc(sarUnit) + ' ' + k.l5TotalM.toFixed(1) + 'M <span style="font-size:var(--p-fs-sm);color:var(--s-muted);font-weight:600;">/ ' + k.targetTotalM.toFixed(1) + 'M</span></div>' +
        '<div class="exec-stat-meta"><span>' + esc(t('execHealthSub')) + ' (' + k.realizationRatePct + '% L5)</span><span class="badge badge-green">' + (k.ragCounts.Green || 0) + ' ' + esc(t('ragGreen')) + '</span><span class="badge badge-amber">' + (k.ragCounts.Amber || 0) + ' ' + esc(t('ragAmber')) + '</span><span class="badge badge-red">' + (k.ragCounts.Red || 0) + ' ' + esc(t('ragRed')) + '</span></div>' +
      '</article>' +
      '<article class="exec-stat-card stat-danger">' +
        '<div class="exec-stat-head"><span>' + esc(t('execVariancesTitle')) + '</span><span class="badge badge-red num">' + (k.ragCounts.Red || 0) + ' ' + esc(t('execRedBlockers')) + '</span></div>' +
        '<div class="exec-stat-value crimson num">' + esc(sarUnit) + ' ' + k.totalDecisionDelayCostM.toFixed(1) + 'M</div>' +
        '<div class="exec-stat-meta"><span>' + esc(t('execDelayExposure')) + '</span><span class="chain-pill num">VaR: ' + k.simValueAtRiskM.toFixed(1) + 'M</span></div>' +
      '</article>' +
      '<article class="exec-stat-card stat-brand">' +
        '<div class="exec-stat-head"><span>' + esc(t('execClosureTitle')) + '</span><span class="badge badge-navy num">' + k.pendingDecisionsCount + ' / ' + k.totalDecisionsCount + '</span></div>' +
        '<div class="exec-stat-value num">' + k.actionClosureRatePct + '% <span style="font-size:var(--p-fs-sm);color:var(--s-muted);font-weight:600;">' + esc(t('execActionClosure')) + '</span></div>' +
        '<div class="exec-stat-meta"><span class="badge badge-amber num">' + k.pendingDecisionsCount + ' ' + esc(t('execPendingDecs')) + '</span><span class="badge badge-red num">' + k.overdueActionsCount + ' ' + esc(t('execOverdueActions')) + '</span></div>' +
      '</article>';

    if (badge) {
      badge.textContent = k.pendingDecisionsCount + ' ' + t('execPendingDecs') + ' · ' + sarUnit + ' ' + k.totalDecisionDelayCostM.toFixed(1) + 'M';
      badge.className = 'badge num ' + (k.pendingDecisionsCount > 0 ? 'badge-red' : 'badge-green');
    }

    renderDecisionSimBar(model);

    var decs = model.allDecisions || [];
    grid.innerHTML = decs.map(function (d) {
      var stCls = d.effectiveStatus === 'Approved' ? ' status-approved' : (d.effectiveStatus === 'Deferred' ? ' status-deferred' : '');
      var optsHtml = (d.options || []).map(function (opt) {
        var isSel = opt.id === d.selectedOptionId;
        var cls = 'decision-option' + (opt.recommended ? ' recommended' : '') + (isSel ? ' selected' : '');
        var imp = opt.impact || { financialDeltaM: 0, scheduleDeltaMonths: 0, strategicDeltaPts: 0, confidencePct: 75 };
        var fc = imp.financialDeltaM > 0 ? 'pos' : (imp.financialDeltaM < 0 ? 'neg' : '');
        var sc = imp.scheduleDeltaMonths < 0 ? 'pos' : (imp.scheduleDeltaMonths > 0 ? 'neg' : '');
        var stc = imp.strategicDeltaPts > 0 ? 'pos' : (imp.strategicDeltaPts < 0 ? 'neg' : '');
        return '<button type="button" class="' + cls + '" data-dec-id="' + d.id + '" data-opt-id="' + opt.id + '" aria-pressed="' + (isSel ? 'true' : 'false') + '">' +
          '<div class="decision-opt-top"><span>' + (isSel ? '● ' : '○ ') + esc(opt.id + ' · ' + field(opt, 'label')) + '</span>' + (opt.recommended ? '<span class="badge badge-green">' + esc(t('decRecommendedBadge')) + '</span>' : '') + '</div>' +
          '<div class="decision-opt-meta"><span class="num"><strong>' + esc(t('decCost')) + ':</strong> ' + esc(sarUnit) + ' ' + opt.costM.toFixed(2) + 'M</span><span><strong>' + esc(t('decTimeImpact')) + ':</strong> ' + esc(field(opt, 'timeImpact')) + '</span></div>' +
          '<div class="opt-impact-row">' +
            '<span class="impact-chip num ' + fc + '">' + esc(t('decImpactFin')) + ': ' + signedNum(imp.financialDeltaM, 2, 'M') + '</span>' +
            '<span class="impact-chip num ' + sc + '">' + esc(t('decImpactSched')) + ': ' + signedNum(imp.scheduleDeltaMonths, 1, state.lang === 'ar' ? 'ش' : 'm') + '</span>' +
            '<span class="impact-chip num ' + stc + '">' + esc(t('decImpactStrat')) + ': ' + signedNum(imp.strategicDeltaPts, 1, 'pt') + '</span>' +
            '<span class="impact-chip num">' + imp.confidencePct + '%</span>' +
          '</div>' +
          '<div style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + esc(field(opt, 'tradeoff')) + '</div>' +
        '</button>';
      }).join('');
      var actualCtrl = d.effectiveStatus === 'Approved'
        ? '<div class="actual-control-box"><span><strong>' + esc(t('effRealizationControl')) + '</strong></span><select class="status-select dec-actual-select" data-dec-id="' + d.id + '" aria-label="' + esc(t('effRealizationControl')) + '">' +
          [65, 85, 92, 95, 100, 115].map(function (pct) { return '<option value="' + pct + '"' + (Math.round(d.realizationPct) === pct ? ' selected' : '') + '>' + pct + '%</option>'; }).join('') +
          (![65, 85, 92, 95, 100, 115].includes(Math.round(d.realizationPct)) ? '<option value="' + Math.round(d.realizationPct) + '" selected>' + Math.round(d.realizationPct) + '%</option>' : '') +
          '</select></div>'
        : '';
      return '<article class="decision-card' + stCls + '">' +
        '<div class="decision-card-head">' +
          '<div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;"><span class="badge badge-navy num">' + d.id + '</span><span class="badge badge-slate num">' + d.initiativeId + '</span>' + ragBadge(d.initRag) + '<span class="badge num ' + statusBadgeCls(d.effectiveStatus) + '">' + esc(statusLabel(d.effectiveStatus)) + '</span></div><h3 class="decision-title">' + esc(field(d, 'title')) + '</h3></div>' +
        '</div>' +
        '<p class="decision-variance"><strong>' + esc(t('decVariance')) + ':</strong> ' + esc(field(d, 'variance')) + '</p>' +
        '<div class="decision-meta-grid">' +
          '<div class="decision-meta-item"><span>' + esc(t('decAuthority')) + '</span><strong>' + esc(field(d, 'authority')) + '</strong></div>' +
          '<div class="decision-meta-item"><span>' + esc(t('decDueDate')) + '</span><strong class="num">' + esc(d.dueDate) + '</strong></div>' +
          '<div class="decision-meta-item" style="grid-column:1 / -1;"><span>' + esc(t('decEscalation')) + '</span><strong>' + esc(field(d, 'escalationPath')) + '</strong></div>' +
        '</div>' +
        '<div class="delay-impact-box"><strong>' + esc(t('decDelayImpact')) + ': <span class="num">' + esc(sarUnit) + ' ' + d.simDelayImpactM.toFixed(1) + 'M</span></strong> — ' + esc(field(d, 'delayImpactDesc')) + '</div>' +
        '<div class="decision-rec-box"><strong>' + esc(t('decRecommendation')) + ':</strong> ' + esc(field(d, 'recommendation')) + '</div>' +
        '<div><div style="font-size:var(--p-fs-xs);font-weight:700;color:var(--s-muted);margin-bottom:6px;">' + esc(t('decOptions')) + '</div><div class="decision-options">' + optsHtml + '</div></div>' +
        actualCtrl +
        '<div class="decision-card-foot">' +
          '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><label style="font-size:var(--p-fs-xs);font-weight:700;color:var(--s-muted);" for="decSel-' + d.id + '">' + esc(t('decStatusLabel')) + '</label><select class="status-select dec-status-select" id="decSel-' + d.id + '" data-dec-id="' + d.id + '">' + decisionStatusOptionsHtml(d.effectiveStatus) + '</select></div>' +
          '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><span class="chain-pill num">' + esc(t('decLinkedActions')) + ': ' + d.linkedActionsClosed + '/' + d.linkedActionsTotal + '</span><button type="button" class="btn btn-ghost btn-sm inspect-init-btn" data-id="' + d.initiativeId + '">' + esc(t('decInspectInit')) + '</button></div>' +
        '</div>' +
      '</article>';
    }).join('');

    renderEffectivenessBlock(
      document.getElementById('execEffectivenessStrip'),
      document.getElementById('execEffectivenessTable'),
      document.getElementById('execEffSummaryBadge'),
      model,
      false
    );

    Charts.renderWaterfall(document.getElementById('execWaterfallChart'), model, state.lang);
    Charts.renderRiskMatrix(document.getElementById('execRiskMatrixChart'), model, state.lang, openDrawer);
    if (badge && isAr) {
      badge.textContent = k.pendingDecisionsCount + ' ' + t('execPendingDecs') + ' · ' + k.totalDecisionDelayCostM.toFixed(1) + ' ' + sarUnit;
    }
  }

  function renderGovernanceTab(model) {
    var decContainer = document.getElementById('decisionRegisterTable');
    var matContainer = document.getElementById('governanceMatrixTable');
    var sumBadge = document.getElementById('govDecSummaryBadge');
    if (!decContainer || !matContainer) return;
    var k = model.kpis, sarUnit = t('unitSar');
    if (sumBadge) sumBadge.textContent = k.approvedDecisionsCount + '/' + k.totalDecisionsCount + ' ' + t('decStatusApproved') + ' · ' + k.closedActionsCount + '/' + k.totalActionsCount + ' ' + t('statusClosed');

    decContainer.innerHTML =
      '<table><thead><tr><th>' + esc(t('colId')) + '</th><th>' + esc(t('execDecisionsTitle')) + '</th><th>' + esc(t('colRaidInit')) + '</th><th>' + esc(t('decSelectedOption')) + '</th><th>' + esc(t('decAuthority')) + '</th><th>' + esc(t('colDueDate')) + '</th><th>' + esc(t('decDelayImpact')) + '</th><th>' + esc(t('decLinkedActions')) + '</th><th>' + esc(t('colStatus')) + '</th></tr></thead><tbody>' +
      (model.decisions.length ? model.decisions.map(function (d) {
        var opt = (d.options || []).find(function (o) { return o.id === d.selectedOptionId; }) || (d.options || [])[0];
        return '<tr><td class="num"><strong>' + d.id + '</strong></td><td><strong>' + esc(field(d, 'title')) + '</strong><br><span style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + esc(d.raidIds.join(', ')) + '</span></td><td><button type="button" class="btn btn-ghost btn-sm inspect-init-btn" data-id="' + d.initiativeId + '">' + d.initiativeId + '</button></td><td><span class="chain-pill">' + esc(opt ? (opt.id + ': ' + (field(opt, 'label').length > 34 ? field(opt, 'label').slice(0, 32) + '…' : field(opt, 'label'))) : '-') + '</span></td><td style="font-size:var(--p-fs-xs);">' + esc(field(d, 'authority')) + '</td><td class="num">' + esc(d.dueDate) + '</td><td class="num" style="color:var(--s-danger);font-weight:700;">' + esc(sarUnit) + ' ' + d.simDelayImpactM.toFixed(1) + 'M</td><td class="num">' + d.linkedActionsClosed + '/' + d.linkedActionsTotal + '</td><td><select class="status-select dec-status-select" data-dec-id="' + d.id + '">' + decisionStatusOptionsHtml(d.effectiveStatus) + '</select></td></tr>';
      }).join('') : '<tr><td colspan="9" class="empty-state-cell">' + esc(t('emptyState')) + '</td></tr>') +
      '</tbody></table>';

    var actions = model.correctiveActions.filter(function (ca) {
      return state.govStatusFilter === 'ALL' || ca.effectiveStatus === state.govStatusFilter;
    });
    matContainer.innerHTML =
      '<table><thead><tr><th>' + esc(t('colId')) + '</th><th>' + esc(t('colMilestone')) + '</th><th>' + esc(t('colRaidInit')) + ' / RAID</th><th>' + esc(t('colDeps')) + '</th><th>' + esc(t('colAction')) + '</th><th>' + esc(t('colOwner')) + '</th><th>' + esc(t('colDueDate')) + '</th><th>' + esc(t('colEscTrigger')) + '</th><th>' + esc(t('colProgress')) + '</th><th>' + esc(t('colStatus')) + '</th></tr></thead><tbody>' +
      (actions.length ? actions.map(function (ca) {
        var btnLbl = ca.effectiveStatus === 'Closed' ? t('btnReopen') : t('btnMarkClosed');
        var depTxt = (ca.dependencyIds && ca.dependencyIds.length) ? ca.dependencyIds.join(', ') : '—';
        return '<tr><td class="num"><strong>' + ca.id + '</strong></td><td><strong>' + esc(field(ca, 'milestone')) + '</strong></td><td><div style="display:flex;gap:4px;flex-wrap:wrap;"><span class="chain-pill num">' + ca.initiativeId + '</span><span class="chain-pill num">' + ca.raidId + '</span>' + (ca.decisionId ? '<span class="badge badge-navy num">' + ca.decisionId + '</span>' : '') + '</div></td><td class="num" style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + esc(depTxt) + '</td><td style="font-size:var(--p-fs-xs);max-width:220px;">' + esc(field(ca, 'action')) + '</td><td style="font-size:var(--p-fs-xs);">' + esc(field(ca, 'owner')) + '</td><td class="num" style="font-size:var(--p-fs-xs);">' + esc(ca.dueDate) + '</td><td style="font-size:var(--p-fs-xs);max-width:200px;"><span class="badge ' + (ca.escalationLevel === 'SteerCo' ? 'badge-red' : 'badge-navy') + '">' + esc(ca.escalationLevel) + '</span><div style="color:var(--s-muted);margin-top:3px;">' + esc(field(ca, 'escalationTrigger')) + '</div></td><td><div class="meter-track" style="width:60px;"><div class="meter-fill" style="width:' + ca.effectiveProgressPct + '%;"></div></div><span class="num" style="font-size:var(--p-fs-xs);">' + ca.effectiveProgressPct + '%</span></td><td><div style="display:grid;gap:5px;"><span class="badge ' + statusBadgeCls(ca.effectiveStatus) + '">' + esc(statusLabel(ca.effectiveStatus)) + '</span><button type="button" class="btn btn-ghost btn-sm action-toggle-btn" data-act-id="' + ca.id + '" data-cur-status="' + ca.effectiveStatus + '" style="min-height:28px;font-size:var(--p-fs-xs);padding:0 9px;">' + esc(btnLbl) + '</button></div></td></tr>';
      }).join('') : '<tr><td colspan="10" class="empty-state-cell">' + esc(t('emptyState')) + '</td></tr>') +
      '</tbody></table>';

    renderEffectivenessBlock(
      document.getElementById('govEffectivenessSummary'),
      document.getElementById('govEffectivenessTable'),
      document.getElementById('govEffSummaryBadge'),
      model,
      true
    );
  }

  function renderSimulatorTab(model) {
    var baseModel = Engine.computePortfolio(data, state.filters, { decisionOverrides: state.decisionOverrides, actionOverrides: state.actionOverrides }), bk = baseModel.kpis, sk = model.kpis;
    document.getElementById('simDelayVal').textContent = '+' + state.sim.extraDelayMonths + ' ' + t('monthsShort');
    document.getElementById('simBudgetVal').textContent = (state.sim.budgetVariancePct >= 0 ? '+' : '') + state.sim.budgetVariancePct + '%';
    document.getElementById('simAdkarVal').textContent = state.sim.adkarShockPts + ' ' + t('unitPts');
    Charts.renderDag(document.getElementById('dagChart'), model, state.sim, state.lang, openDrawer);
    var metrics = [
      { label: t('simMetricL4'), base: bk.l4TotalM.toFixed(1), sim: sk.l4TotalM.toFixed(1), delta: (sk.l4TotalM - bk.l4TotalM).toFixed(1), badIfNeg: true },
      { label: t('simMetricL5'), base: bk.l5TotalM.toFixed(1), sim: sk.l5TotalM.toFixed(1), delta: (sk.l5TotalM - bk.l5TotalM).toFixed(1), badIfNeg: true },
      { label: t('simMetricVaR'), base: bk.baseValueAtRiskM.toFixed(1), sim: sk.simValueAtRiskM.toFixed(1), delta: (sk.simValueAtRiskM - bk.baseValueAtRiskM).toFixed(1), badIfPos: true },
      { label: t('simMetricBudget'), base: bk.baseBudgetTotalM.toFixed(1), sim: sk.simBudgetTotalM.toFixed(1), delta: (sk.simBudgetTotalM - bk.baseBudgetTotalM).toFixed(1), badIfPos: true },
      { label: t('simMetricRoi'), base: bk.portfolioRoi.toFixed(2) + 'x', sim: sk.portfolioRoi.toFixed(2) + 'x', delta: (sk.portfolioRoi - bk.portfolioRoi).toFixed(2) + 'x', badIfNeg: true },
      { label: t('simMetricRippled'), base: '0', sim: String(sk.cascadeCount), delta: '+' + sk.cascadeCount, badIfPos: true }
    ];
    document.getElementById('simComparisonTable').innerHTML =
      '<table><thead><tr><th>' + esc(t('colMetric')) + '</th><th>' + esc(t('simBaseCol')) + '</th><th>' + esc(t('simStressCol')) + '</th><th>' + esc(t('simDeltaCol')) + '</th></tr></thead><tbody>' +
      metrics.map(function (m) {
        var dNum = parseFloat(m.delta), cls = ((m.badIfNeg && dNum < 0) || (m.badIfPos && dNum > 0)) ? 'color:var(--s-danger);font-weight:700;' : (dNum !== 0 ? 'color:var(--s-accent);font-weight:700;' : '');
        return '<tr><td>' + esc(m.label) + '</td><td class="num">' + esc(m.base) + '</td><td class="num"><strong>' + esc(m.sim) + '</strong></td><td class="num" style="' + cls + '">' + esc((dNum > 0 && !String(m.delta).startsWith('+') ? '+' : '') + m.delta) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderRaidAndRegions(model) {
    var raidList = model.raid.filter(function (r) {
      if (state.raidType !== 'ALL' && r.type !== state.raidType) return false;
      if (state.raidCell && (r.likelihood + '-' + r.impact) !== state.raidCell) return false;
      return true;
    });
    document.getElementById('raidFilterInfo').textContent = state.raidCell ? (state.lang === 'ar' ? 'مصفى على الخلية ' + state.raidCell : 'Filtered by cell ' + state.raidCell) : '';
    Charts.renderHeatmap(document.getElementById('heatmapChart'), model.raid, state.lang, state.raidCell, function (cell) { state.raidCell = state.raidCell === cell ? null : cell; renderRaidAndRegions(model); });
    var raidBody = raidList.length
      ? raidList.map(function (r) {
          var sevCls = r.severity >= 15 ? 'badge-red' : (r.severity >= 8 ? 'badge-amber' : 'badge-green');
          var escTxt = r.escalation === 'SteerCo' ? t('escSteerCo') : r.escalation;
          var linkPills = (r.decisionId ? '<span class="badge badge-navy num">' + esc(r.decisionId) + '</span> ' : '') + (r.actionId ? '<span class="chain-pill num">' + esc(r.actionId) + '</span>' : '');
          return '<tr><td class="num"><strong>' + r.id + '</strong></td><td><span class="badge badge-slate">' + esc(raidTypeLabel(r.type)) + '</span></td><td><strong>' + esc(field(r, 'title')) + '</strong><br><span style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + esc(field(r, 'mitigation')) + '</span><div style="margin-top:4px;font-size:var(--p-fs-xs);color:var(--s-muted);"><strong>' + esc(t('colMilestone')) + ':</strong> ' + esc(field(r, 'linkedMilestone')) + ' · <strong>' + esc(t('colOwner')) + ':</strong> ' + esc(field(r, 'owner')) + '</div><div style="margin-top:2px;font-size:var(--p-fs-xs);color:var(--s-danger);">' + esc(field(r, 'escalationTrigger')) + '</div></td><td class="num">' + r.initiativeId + '</td><td class="num" style="font-size:var(--p-fs-xs);">' + esc(r.dueDate || '—') + '<br><span class="badge ' + statusBadgeCls(r.status || 'Open') + '" style="margin-top:3px;">' + esc(statusLabel(r.status || 'Open')) + '</span></td><td>' + (linkPills || '—') + '</td><td><span class="badge num ' + sevCls + '">' + r.likelihood + '×' + r.impact + '=' + r.severity + '</span></td><td><span class="badge ' + (r.escalation === 'SteerCo' ? 'badge-red' : 'badge-navy') + '">' + esc(escTxt) + '</span></td></tr>';
        }).join('')
      : '<tr><td colspan="8" class="empty-state-cell">' + esc(t('emptyRaidState')) + '</td></tr>';
    document.getElementById('raidTableContainer').innerHTML =
      '<table><thead><tr><th>' + esc(t('colId')) + '</th><th>' + esc(t('colRaidType')) + '</th><th>' + esc(t('colRaidTitle')) + '</th><th>' + esc(t('colRaidInit')) + '</th><th>' + esc(t('colRaidDue')) + '</th><th>' + esc(t('colRaidLink')) + '</th><th>' + esc(t('colRaidLi')) + '</th><th>' + esc(t('colRaidEsc')) + '</th></tr></thead><tbody>' +
      raidBody + '</tbody></table>';

    var adkarNames = t('adkarNames');
    document.getElementById('regionsTableContainer').innerHTML =
      '<table><thead><tr><th>#</th><th>' + esc(t('colRegion')) + '</th><th>A</th><th>D</th><th>K</th><th>Ab</th><th>R</th><th>' + esc(t('colAvg')) + '</th><th>' + esc(t('colBlocking')) + '</th><th>' + esc(t('colActiveInits')) + '</th></tr></thead><tbody>' +
      model.regions.map(function (reg) {
        return '<tr class="reg-row" data-rid="' + reg.id + '" style="cursor:pointer;"><td class="num">' + reg.id + '</td><td><strong>' + esc(field(reg, 'name')) + '</strong></td><td>' + scoreChip(reg.A) + '</td><td>' + scoreChip(reg.D) + '</td><td>' + scoreChip(reg.K) + '</td><td>' + scoreChip(reg.Ab) + '</td><td>' + scoreChip(reg.R) + '</td><td class="num"><strong>' + reg.avgScore + '</strong></td><td><span class="badge ' + (reg.blockingScore < 55 ? 'badge-red' : 'badge-amber') + '">' + esc(adkarNames[reg.blockingStage] || reg.blockingStage) + ' (' + reg.blockingScore + ')</span></td><td class="num">' + reg.initiativesActive + '</td></tr>';
      }).join('') + '</tbody></table>';
    document.querySelectorAll('.reg-row').forEach(function (el) {
      el.addEventListener('click', function () { openRegionDrawer(el.getAttribute('data-rid')); });
    });
  }

  function renderMethodology() {
    document.getElementById('stageGatesTable').innerHTML =
      '<table><thead><tr><th>' + esc(t('colGate')) + '</th><th>' + esc(t('colStageName')) + '</th><th>' + esc(t('colSignOff')) + '</th><th>' + esc(t('colExitCriteria')) + '</th></tr></thead><tbody>' +
      data.stageGates.map(function (g) { return '<tr><td><span class="badge badge-navy">' + g.code + '</span></td><td><strong>' + esc(field(g, 'name')) + '</strong></td><td>' + esc(field(g, 'signOff')) + '</td><td>' + esc(field(g, 'criteria')) + '</td></tr>'; }).join('') + '</tbody></table>';
    document.getElementById('formulaList').innerHTML = t('methFormulaList').map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('');
    document.getElementById('authorCardTitle').textContent = t('authorCardTitle');
    document.getElementById('authorSummary').textContent = t('authorSummary');
    document.getElementById('disclaimerBox').textContent = field(data.meta, 'disclaimer');
  }

  function showDrawerHtml(html) {
    var drawer = document.getElementById('initDrawer');
    var bd = document.getElementById('initDrawerBackdrop');
    drawer.innerHTML = html;
    bd.classList.add('open');
    bd.setAttribute('aria-hidden', 'false');
    if (root.VROMotion) root.VROMotion.animateDrawerOpen(drawer);
    document.getElementById('closeDrawerBtn').addEventListener('click', closeDrawer);
  }

  function openDrawer(initId) {
    var model = Engine.computePortfolio(data, {}, getSimState()), it = model.allInitiatives.find(function (x) { return x.id === initId; });
    if (!it) return;
    var downstream = model.dependents[it.id] || [], adkarNames = t('adkarNames'), stages = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5'], currIdx = stages.indexOf(it.stage);
    var linkedRaids = (model.raid || []).filter(function (r) { return r.initiativeId === it.id; });
    var linkedActions = (model.allCorrectiveActions || []).filter(function (ca) { return ca.initiativeId === it.id; });
    var linkedDecs = (model.allDecisions || []).filter(function (d) { return d.initiativeId === it.id; });
    var milestones = (state.lang === 'ar' ? it.milestones_ar : it.milestones_en) || [];
    var sarUnit = t('unitSar');

    var html = '<div class="drawer-head"><div><div class="badge badge-navy" style="margin-bottom:6px;">' + it.id + ' · ' + it.pillarId + ' · ' + it.stage + '</div><h3 style="margin:0;color:var(--s-ink);font-size:var(--p-fs-lg);">' + esc(field(it, 'title')) + '</h3><div style="font-size:var(--p-fs-xs);color:var(--s-muted);margin-top:3px;">' + esc(field(it, 'owner')) + '</div></div><button type="button" class="btn btn-ghost btn-sm" id="closeDrawerBtn">' + esc(t('drawerClose')) + '</button></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerGateChecklist')) + '</h4><div style="display:flex;gap:6px;flex-wrap:wrap;">' + stages.map(function (st, idx) { return '<span class="badge ' + (idx <= currIdx ? 'badge-green' : 'badge-slate') + '">' + st + (idx <= currIdx ? ' ✓' : '') + '</span>'; }).join('') + '</div></div>';
    if (milestones.length) {
      html += '<div class="drawer-section"><h4>' + esc(t('drawerMilestones')) + '</h4><div style="display:flex;gap:6px;flex-wrap:wrap;">' + milestones.map(function (m) { return '<span class="chain-pill">' + esc(m) + '</span>'; }).join('') + '</div></div>';
    }
    html += '<div class="drawer-section"><h4>' + esc(t('drawerAdkar')) + '</h4><div class="adkar-bars">' + Engine.ADKAR_KEYS.map(function (k) { var val = it.adkar[k], col = val >= 75 ? '#0D6E5B' : (val >= 58 ? '#B45309' : '#B91C1C'); return '<div class="adkar-bar-row"><span>' + esc(adkarNames[k]) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + val + '%;background:' + col + ';"></div></div><strong class="num">' + val + '</strong></div>'; }).join('') + '</div></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerDeps')) + '</h4><p style="margin:0;color:var(--s-muted);">' + (it.dependencies.length ? esc(it.dependencies.join(', ')) : esc(t('drawerNoDeps'))) + '</p></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerDownstream')) + '</h4><p style="margin:0;color:var(--s-muted);">' + (downstream.length ? esc(downstream.join(', ')) : esc(t('drawerNoDownstream'))) + '</p></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerBlocker')) + '</h4><p style="margin:0;padding:10px;background:var(--s-warning-bg);border-radius:6px;color:var(--s-ink);">' + esc(field(it, 'blocker')) + '</p></div>';
    if (linkedDecs.length) {
      html += '<div class="drawer-section"><h4>' + esc(t('drawerDecisionPack')) + '</h4>' + linkedDecs.map(function (d) {
        return '<div class="drawer-item-card" style="border-inline-start:3px solid var(--s-danger);"><div class="drawer-item-meta"><span class="badge badge-navy num">' + d.id + '</span><span class="badge ' + statusBadgeCls(d.effectiveStatus) + '">' + esc(statusLabel(d.effectiveStatus)) + '</span><strong class="num" style="color:var(--s-danger);">' + esc(sarUnit) + ' ' + d.simDelayImpactM.toFixed(1) + 'M</strong></div><strong>' + esc(field(d, 'title')) + '</strong><div style="color:var(--s-accent);"><strong>' + esc(t('decRecommendation')) + ':</strong> ' + esc(field(d, 'recommendation')) + '</div><div class="drawer-item-meta"><span><strong>' + esc(t('decAuthority')) + ':</strong> ' + esc(field(d, 'authority')) + '</span><span class="num"><strong>' + esc(t('decDueDate')) + ':</strong> ' + esc(d.dueDate) + '</span></div></div>';
      }).join('') + '</div>';
    } else {
      html += '<div class="drawer-section"><h4>' + esc(t('drawerSteerCoAsk')) + '</h4><p style="margin:0;padding:10px;background:var(--s-surface-accent);border-radius:6px;color:var(--s-brand);font-weight:600;">' + esc(field(it, 'steerCoAsk')) + '</p></div>';
    }
    html += '<div class="drawer-section"><h4>' + esc(t('drawerLinkedRaid')) + '</h4>' + (linkedRaids.length ? linkedRaids.map(function (r) {
      return '<div class="drawer-item-card"><div class="drawer-item-meta"><span class="badge badge-slate">' + esc(r.id + ' · ' + raidTypeLabel(r.type)) + '</span><span class="badge num ' + (r.severity >= 15 ? 'badge-red' : 'badge-amber') + '">' + r.likelihood + '×' + r.impact + '=' + r.severity + '</span><span class="num">' + esc(r.dueDate || '') + '</span></div><strong>' + esc(field(r, 'title')) + '</strong><div style="color:var(--s-muted);">' + esc(field(r, 'escalationTrigger')) + '</div></div>';
    }).join('') : '<p style="margin:0;color:var(--s-muted);font-size:var(--p-fs-xs);">' + esc(t('drawerNoRaid')) + '</p>') + '</div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerCorrectiveActions')) + '</h4>' + (linkedActions.length ? linkedActions.map(function (ca) {
      return '<div class="drawer-item-card"><div class="drawer-item-meta"><span class="chain-pill num">' + ca.id + '</span><span class="badge ' + statusBadgeCls(ca.effectiveStatus) + '">' + esc(statusLabel(ca.effectiveStatus)) + '</span><span class="num">' + esc(ca.dueDate) + '</span></div><strong>' + esc(field(ca, 'action')) + '</strong><div class="drawer-item-meta"><span>' + esc(field(ca, 'owner')) + '</span><span>' + esc(ca.escalationLevel) + '</span></div></div>';
    }).join('') : '<p style="margin:0;color:var(--s-muted);font-size:var(--p-fs-xs);">' + esc(t('drawerNoActions')) + '</p>') + '</div>';
    showDrawerHtml(html);
  }

  function openRegionDrawer(regionId) {
    var model = Engine.computePortfolio(data, {}, getSimState());
    var reg = (model.regions || []).find(function (r) { return r.id === regionId; });
    if (!reg) return;
    var adkarNames = t('adkarNames');
    var avgCol = reg.avgScore >= 75 ? 'badge-green' : (reg.avgScore >= 60 ? 'badge-amber' : 'badge-red');
    var html = '<div class="drawer-head"><div><div class="badge badge-navy" style="margin-bottom:6px;">' + esc(reg.id + ' · ' + t('regionDrawerBadge')) + '</div><h3 style="margin:0;color:var(--s-ink);font-size:var(--p-fs-lg);">' + esc(field(reg, 'name')) + '</h3></div><button type="button" class="btn btn-ghost btn-sm" id="closeDrawerBtn">' + esc(t('drawerClose')) + '</button></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('regionDrawerAvg')) + '</h4><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;"><span class="badge ' + avgCol + '" style="font-size:var(--p-fs-md);padding:6px 12px;">' + reg.avgScore + ' / 100</span><span class="badge badge-slate">' + esc(t('regionDrawerActive') + ': ' + reg.initiativesActive) + '</span></div></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerAdkar')) + '</h4><div class="adkar-bars">' + Engine.ADKAR_KEYS.map(function (k) { var val = reg[k], col = val >= 75 ? '#0D6E5B' : (val >= 58 ? '#B45309' : '#B91C1C'); return '<div class="adkar-bar-row"><span>' + esc(adkarNames[k]) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + val + '%;background:' + col + ';"></div></div><strong class="num">' + val + '</strong></div>'; }).join('') + '</div></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('regionDrawerBlocking')) + '</h4><p style="margin:0;padding:10px;background:var(--s-warning-bg);border-radius:6px;color:var(--s-ink);font-weight:700;">' + esc((adkarNames[reg.blockingStage] || reg.blockingStage) + ' (' + reg.blockingScore + ' / 100)') + '</p></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('regionDrawerActionTitle')) + '</h4><p style="margin:0;padding:10px;background:var(--s-surface-accent);border-radius:6px;color:var(--s-brand);font-weight:600;">' + esc(t('regionDrawerActionDesc')) + '</p></div>';
    showDrawerHtml(html);
  }

  function closeDrawer() {
    var bd = document.getElementById('initDrawerBackdrop');
    bd.classList.remove('open');
    bd.setAttribute('aria-hidden', 'true');
  }

  function closeFlashReport() {
    var fm = document.getElementById('flashModal');
    fm.classList.remove('open');
    fm.setAttribute('aria-hidden', 'true');
    document.getElementById('flashModalContent').innerHTML = '';
  }

  function openFlashReport() {
    var model = Engine.computePortfolio(data, state.filters, getSimState()), k = model.kpis, sarUnit = t('unitSar');
    var topDecisions = (model.allDecisions || []).slice(0, 3);
    var html = '<div class="modal-actions no-print"><strong style="color:var(--s-ink);font-size:var(--p-fs-md);">' + esc(t('flashTitle')) + '</strong><div style="display:flex;gap:8px;"><button type="button" class="btn btn-primary btn-sm" id="printFlashBtn">' + esc(t('flashPrint')) + '</button><button type="button" class="btn btn-ghost btn-sm" id="closeFlashBtn">' + esc(t('flashClose')) + '</button></div></div>';
    html += '<p style="margin:0 0 12px;padding:10px 12px;background:var(--s-surface-alt);border-inline-start:4px solid var(--s-accent);font-weight:600;">' + esc(field(model, 'headline')) + '</p>';
    html += '<div class="flash-grid">' +
      '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiTarget')) + '</div><div class="kpi-num num" style="font-size:var(--p-fs-lg);">' + esc(sarUnit) + ' ' + k.targetTotalM.toFixed(1) + 'M</div></div>' +
      '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiRunRate')) + '</div><div class="kpi-num num" style="font-size:var(--p-fs-lg);">' + esc(sarUnit) + ' ' + k.l4TotalM.toFixed(1) + 'M</div></div>' +
      '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiAudited')) + '</div><div class="kpi-num num emerald" style="font-size:var(--p-fs-lg);">' + esc(sarUnit) + ' ' + k.l5TotalM.toFixed(1) + 'M</div></div>' +
      '<div class="flash-box"><div class="kpi-label">' + esc(t('decDelayImpact')) + '</div><div class="kpi-num num crimson" style="font-size:var(--p-fs-lg);">' + esc(sarUnit) + ' ' + k.totalDecisionDelayCostM.toFixed(1) + 'M</div></div></div>';
    html += '<h3 style="margin:0 0 8px;font-size:var(--p-fs-sm);color:var(--s-ink);">' + esc(t('flashDecisionsHeader')) + '</h3><ol style="margin:0;padding-inline-start:20px;display:grid;gap:8px;font-size:var(--p-fs-sm);">' +
      topDecisions.map(function (d) {
        return '<li><strong>[' + d.id + ' · ' + d.initiativeId + '] ' + esc(field(d, 'title')) + '</strong><br><span style="color:var(--s-accent);">' + esc(field(d, 'recommendation')) + '</span><br><span style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + esc(t('decAuthority')) + ': ' + esc(field(d, 'authority')) + ' · ' + esc(t('decDueDate')) + ': ' + esc(d.dueDate) + ' · ' + esc(t('decDelayImpact')) + ': ' + esc(sarUnit) + ' ' + d.simDelayImpactM.toFixed(1) + 'M</span></li>';
      }).join('') + '</ol>';
    document.getElementById('flashModalContent').innerHTML = html;
    var fm = document.getElementById('flashModal');
    fm.classList.add('open');
    fm.setAttribute('aria-hidden', 'false');
    document.getElementById('closeFlashBtn').addEventListener('click', closeFlashReport);
    document.getElementById('printFlashBtn').addEventListener('click', function () { window.print(); });
  }

  /* Live 6-Slide Interactive Presentation Mode */
  function renderPresentSlide() {
    var model = Engine.computePortfolio(data, state.filters, getSimState()), k = model.kpis;
    var isAr = state.lang === 'ar', sarUnit = t('unitSar');
    var stage = document.getElementById('presentStage');
    var sortedRegs = (model.regions || []).slice().sort(function (a, b) { return a.avgScore - b.avgScore; });
    var r1 = sortedRegs[0], r2 = sortedRegs[1];
    var adkarNames = t('adkarNames');
    var slide5Sub = (r1 && r2)
      ? (isAr
        ? ('تركز الاختناقات في ' + r1.name_ar + ' (' + r1.avgScore + ') و' + r2.name_ar + ' (' + r2.avgScore + ') — أبرز نقطة تعثر: ' + (adkarNames[r1.blockingStage] || r1.blockingStage) + '.')
        : ((adkarNames[r1.blockingStage] || r1.blockingStage) + ' bottlenecks in ' + r1.name_en + ' (' + r1.avgScore + ') and ' + r2.name_en + ' (' + r2.avgScore + ') drive regional deployment pacing.'))
      : '';
    var backlogM = Math.max(0, k.l4TotalM - k.l5TotalM).toFixed(1);

    var slides = [
      {
        topic: t('presSlide1Topic'),
        title: isAr
          ? (k.l4TotalM.toFixed(1) + ' مليون ريال تشغيل فعلي مقابل ' + k.l5TotalM.toFixed(1) + ' مليون مدقق مالياً')
          : ('SAR ' + k.l4TotalM.toFixed(1) + 'M Run-Rate vs. SAR ' + k.l5TotalM.toFixed(1) + 'M Audited Realization'),
        sub: field(model, 'headline'),
        render: function (el) {
          el.innerHTML = '<div class="flash-grid" style="margin:10px 0 22px;">' +
            '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiTarget')) + '</div><div class="kpi-num num">' + esc(sarUnit) + ' ' + k.targetTotalM.toFixed(1) + 'M</div></div>' +
            '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiCommitted')) + '</div><div class="kpi-num num">' + esc(sarUnit) + ' ' + k.l3TotalM.toFixed(1) + 'M</div></div>' +
            '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiAudited')) + '</div><div class="kpi-num num emerald">' + esc(sarUnit) + ' ' + k.l5TotalM.toFixed(1) + 'M</div></div>' +
            '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiRisk')) + '</div><div class="kpi-num num crimson">' + esc(sarUnit) + ' ' + k.simValueAtRiskM.toFixed(1) + 'M</div></div></div>' +
            '<div id="presChart0" class="chart-box"></div>';
          Charts.renderWaterfall(document.getElementById('presChart0'), model, state.lang);
        }
      },
      {
        topic: t('presSlide2Topic'),
        title: t('presSlide2Title'),
        sub: t('presSlide2Sub'),
        render: function (el) { el.innerHTML = '<div id="presChart1" class="chart-box"></div>'; Charts.renderSankey(document.getElementById('presChart1'), model, state.lang, state.filters.pillarId, null); }
      },
      {
        topic: t('presSlide3Topic'),
        title: t('presSlide3Title'),
        sub: t('presSlide3Sub'),
        render: function (el) {
          el.innerHTML = '<div class="grid-2-eq"><div id="presChart2a" class="chart-box"></div><div id="presChart2b" class="chart-box"></div></div>';
          Charts.renderTrajectory(document.getElementById('presChart2a'), model, state.horizonMonths, state.lang);
          Charts.renderRiskMatrix(document.getElementById('presChart2b'), model, state.lang, null);
        }
      },
      {
        topic: t('presSlide4Topic'),
        title: t('presSlide4Title'),
        sub: t('presSlide4Sub'),
        render: function (el) {
          el.innerHTML = '<div class="grid-2-eq"><div id="presChart3a" class="chart-box"></div><div id="presChart3b" class="chart-box"></div></div>';
          Charts.renderPillarDonut(document.getElementById('presChart3a'), model, state.lang, state.filters.pillarId, null);
          Charts.renderFunnel(document.getElementById('presChart3b'), model, state.filters.stage, state.lang, null);
        }
      },
      {
        topic: t('presSlide5Topic'),
        title: t('presSlide5Title'),
        sub: slide5Sub,
        render: function (el) { el.innerHTML = '<div id="presChart4" class="chart-box"></div>'; Charts.renderAdkarMatrix(document.getElementById('presChart4'), model, state.lang, null); }
      },
      {
        topic: t('presSlide6Topic'),
        title: t('presSlide6Title'),
        sub: isAr
          ? ('إجراءات اللجنة التوجيهية لتحويل ' + backlogM + ' مليون ريال بانتظار التدقيق إلى وفورات محققة.')
          : ('SteerCo action items to convert SAR ' + backlogM + 'M backlog into audited savings.'),
        render: function (el) {
          var decs = (model.allDecisions || []).slice(0, 5);
          el.innerHTML = '<table><thead><tr><th>' + esc(t('colId')) + '</th><th>' + esc(t('presColEscDecision')) + '</th><th>' + esc(t('decRecommendation')) + '</th><th>' + esc(t('decAuthority')) + '</th><th>' + esc(t('decDueDate')) + '</th><th>' + esc(t('decDelayImpact')) + '</th></tr></thead><tbody>' +
            decs.map(function (d) {
              return '<tr><td class="num"><strong>' + d.id + '</strong><br><span style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + d.initiativeId + '</span></td><td><strong>' + esc(field(d, 'title')) + '</strong></td><td style="font-size:var(--p-fs-xs);">' + esc(field(d, 'recommendation')) + '</td><td style="font-size:var(--p-fs-xs);">' + esc(field(d, 'authority')) + '</td><td class="num">' + esc(d.dueDate) + '</td><td><span class="badge badge-red num">' + esc(sarUnit) + ' ' + d.simDelayImpactM.toFixed(1) + 'M</span></td></tr>';
            }).join('') +
            '</tbody></table>';
        }
      }
    ];
    var idx = ((state.presentIdx % slides.length) + slides.length) % slides.length;
    state.presentIdx = idx;
    var s = slides[idx];
    document.getElementById('presentCounter').textContent = (idx + 1) + ' / ' + slides.length;
    document.getElementById('presentTopic').textContent = s.topic || t('presBarTopic');
    stage.innerHTML = '<div><h2 class="present-title">' + esc(s.title) + '</h2><p class="present-sub">' + esc(s.sub) + '</p></div><div id="presentBody"></div>';
    s.render(document.getElementById('presentBody'));
  }

  function closePresentMode() {
    var pm = document.getElementById('presentModal');
    pm.classList.remove('open');
    pm.setAttribute('aria-hidden', 'true');
  }

  function renderAll(opts) {
    var model = Engine.computePortfolio(data, state.filters, getSimState());
    var banner = document.getElementById('answerBanner');
    banner.classList.toggle('sim-active', model.isSimActive);
    document.getElementById('simActiveTag').style.display = model.isSimActive ? 'inline-flex' : 'none';
    document.getElementById('btnResetSimBanner').style.display = model.isSimActive ? 'inline-flex' : 'none';
    document.getElementById('answerText').textContent = field(model, 'headline');

    function onPillarClick(pid) {
      state.filters.pillarId = state.filters.pillarId === pid ? 'ALL' : pid;
      document.getElementById('filterPillar').value = state.filters.pillarId;
      renderAll();
    }

    renderKpis(model, Boolean(opts && opts.animateKpis));
    renderExecutiveCockpit(model);
    Charts.renderSankey(document.getElementById('sankeyChart'), model, state.lang, state.filters.pillarId, onPillarClick);
    Charts.renderWaterfall(document.getElementById('waterfallChart'), model, state.lang);
    Charts.renderTrajectory(document.getElementById('trajectoryChart'), model, state.horizonMonths, state.lang);
    Charts.renderPillarDonut(document.getElementById('pillarDonutChart'), model, state.lang, state.filters.pillarId, onPillarClick);
    Charts.renderRiskMatrix(document.getElementById('riskMatrixChart'), model, state.lang, openDrawer);
    Charts.renderAdkarMatrix(document.getElementById('adkarMatrixChart'), model, state.lang, function (rid) {
      flyToRegion(rid);
      openRegionDrawer(rid);
    });
    Charts.renderFunnel(document.getElementById('funnelChart'), model, state.filters.stage, state.lang, function (clickedStage) {
      state.filters.stage = state.filters.stage === clickedStage ? 'ALL' : clickedStage;
      document.getElementById('filterStage').value = state.filters.stage;
      renderAll();
    });
    renderOverviewTable(model);
    renderValueTree(model);
    renderGovernanceTab(model);
    renderPortfolioTable(model);
    renderSimulatorTab(model);
    renderRaidAndRegions(model);
    renderMethodology();
    if (earthArt) {
      var nextDots = buildArtDots(model);
      var sig = dotsSignature(nextDots);
      if (sig !== lastDotsSig) {
        lastDotsSig = sig;
        earthArt.setDots(nextDots);
      }
    }
    var pm = document.getElementById('presentModal');
    if (pm && pm.classList.contains('open')) renderPresentSlide();
    if (root.VROMotion) {
      root.VROMotion.animateChartBars(document.getElementById(state.viewMode === 'executive' ? 'executiveCockpit' : 'tab-overview'));
      if (model.isSimActive) root.VROMotion.pulseShockedNodes(document.getElementById('dagChart'));
      else root.VROMotion.stopShockPulse();
    }
  }

  function resetSim() {
    state.sim = { shockInitId: 'INIT-01', extraDelayMonths: 0, budgetVariancePct: 0, adkarShockPts: 0 };
    document.getElementById('simInitSelect').value = 'INIT-01';
    document.getElementById('simDelayRange').value = 0;
    document.getElementById('simBudgetRange').value = 0;
    document.getElementById('simAdkarRange').value = 0;
    renderAll();
  }

  function bindEvents() {
    document.getElementById('btnThemeToggle').addEventListener('click', function () { applyTheme(state.theme === 'dark' ? 'light' : 'dark'); });
    document.getElementById('btnModeExec').addEventListener('click', function () { state.viewMode = 'executive'; applyViewMode(); renderAll(); });
    document.getElementById('btnModeOps').addEventListener('click', function () { state.viewMode = 'operational'; applyViewMode(); renderAll(); });
    document.getElementById('btnGoOperational').addEventListener('click', function () { openOperationalTab('overview'); renderAll(); });
    document.getElementById('btnJumpGovernance').addEventListener('click', function () { openOperationalTab('governance'); renderAll(); });
    document.querySelectorAll('.gov-filter-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.govStatusFilter = btn.getAttribute('data-gstatus');
        document.querySelectorAll('.gov-filter-btn').forEach(function (b) { b.classList.toggle('active-pill', b === btn); });
        renderAll();
      });
    });
    document.getElementById('mainContent').addEventListener('click', function (ev) {
      if (ev.target.closest('#btnToggleDecSim')) {
        state.applyDecisionSim = !state.applyDecisionSim;
        renderAll();
        return;
      }
      if (ev.target.closest('#btnResetDecOptions')) {
        state.decisionOverrides = {};
        state.actualOverrides = {};
        state.applyDecisionSim = false;
        renderAll();
        return;
      }
      var optBtn = ev.target.closest('.decision-option');
      if (optBtn) {
        var did = optBtn.getAttribute('data-dec-id'), oid = optBtn.getAttribute('data-opt-id');
        state.decisionOverrides[did] = Object.assign({}, state.decisionOverrides[did], { selectedOptionId: oid });
        renderAll();
        return;
      }
      var inspBtn = ev.target.closest('.inspect-init-btn');
      if (inspBtn) {
        openDrawer(inspBtn.getAttribute('data-id'));
        return;
      }
      var actBtn = ev.target.closest('.action-toggle-btn');
      if (actBtn) {
        var aid = actBtn.getAttribute('data-act-id'), cur = actBtn.getAttribute('data-cur-status');
        state.actionOverrides[aid] = { status: cur === 'Closed' ? 'In Progress' : 'Closed' };
        renderAll();
      }
    });
    document.getElementById('mainContent').addEventListener('change', function (ev) {
      var sel = ev.target.closest('.dec-status-select');
      if (sel) {
        var did = sel.getAttribute('data-dec-id');
        state.decisionOverrides[did] = Object.assign({}, state.decisionOverrides[did], { status: sel.value });
        renderAll();
        return;
      }
      var actSel = ev.target.closest('.dec-actual-select');
      if (actSel) {
        var adid = actSel.getAttribute('data-dec-id');
        state.actualOverrides[adid] = { realizationPct: Number(actSel.value) };
        renderAll();
      }
    });
    document.getElementById('btnCamOrbital').addEventListener('click', function () { if (earthArt) earthArt.set({ view: Object.assign({}, CAMERAS.orbital) }); });
    document.getElementById('btnCamRiyadh').addEventListener('click', function () { if (earthArt) earthArt.set({ view: Object.assign({}, CAMERAS.riyadh) }); });
    document.getElementById('btnCamWest').addEventListener('click', function () { if (earthArt) earthArt.set({ view: Object.assign({}, CAMERAS.west) }); });

    document.getElementById('btnPresentMode').addEventListener('click', function () {
      state.presentIdx = 0;
      renderPresentSlide();
      var pm = document.getElementById('presentModal');
      pm.classList.add('open');
      pm.setAttribute('aria-hidden', 'false');
    });
    document.getElementById('btnPresClose').addEventListener('click', closePresentMode);
    document.getElementById('btnPresPrev').addEventListener('click', function () { state.presentIdx -= 1; renderPresentSlide(); });
    document.getElementById('btnPresNext').addEventListener('click', function () { state.presentIdx += 1; renderPresentSlide(); });
    document.getElementById('presentModal').addEventListener('click', function (e) { if (e.target === e.currentTarget) closePresentMode(); });

    document.addEventListener('keydown', function (ev) {
      var pm = document.getElementById('presentModal');
      var fm = document.getElementById('flashModal');
      var dr = document.getElementById('initDrawerBackdrop');
      if (ev.key === 'Escape') {
        if (pm && pm.classList.contains('open')) closePresentMode();
        else if (fm && fm.classList.contains('open')) closeFlashReport();
        else if (dr && dr.classList.contains('open')) closeDrawer();
        return;
      }
      if (pm && pm.classList.contains('open')) {
        var step = state.lang === 'ar' ? -1 : 1;
        if (ev.key === 'ArrowRight') { state.presentIdx += step; renderPresentSlide(); }
        else if (ev.key === 'ArrowLeft') { state.presentIdx -= step; renderPresentSlide(); }
      }
    });

    document.getElementById('btnLangToggle').addEventListener('click', function () { state.lang = state.lang === 'en' ? 'ar' : 'en'; applyTranslations(); renderAll(); });
    document.querySelectorAll('.horizon-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.horizonMonths = Number(btn.getAttribute('data-horizon'));
        document.querySelectorAll('.horizon-btn').forEach(function (b) { b.classList.toggle('active-pill', b === btn); });
        renderAll();
      });
    });
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.tab = btn.getAttribute('data-tab');
        document.querySelectorAll('.tab-btn').forEach(function (b) { var act = b === btn; b.classList.toggle('active', act); b.setAttribute('aria-selected', act ? 'true' : 'false'); });
        document.querySelectorAll('.tab-panel').forEach(function (p) { var act = p.id === 'tab-' + state.tab; p.classList.toggle('active', act); if (act && root.VROMotion) root.VROMotion.animateTabSwitch(p); });
      });
    });

    document.getElementById('filterPillar').addEventListener('change', function (e) { state.filters.pillarId = e.target.value; renderAll(); });
    document.getElementById('filterStage').addEventListener('change', function (e) { state.filters.stage = e.target.value; renderAll(); });
    document.getElementById('filterRag').addEventListener('change', function (e) { state.filters.rag = e.target.value; renderAll(); });
    document.getElementById('filterSearch').addEventListener('input', function (e) { state.filters.search = e.target.value; renderAll(); });
    document.getElementById('btnResetFilters').addEventListener('click', function () {
      state.filters = { pillarId: 'ALL', stage: 'ALL', rag: 'ALL', search: '' };
      document.getElementById('filterPillar').value = 'ALL'; document.getElementById('filterStage').value = 'ALL'; document.getElementById('filterRag').value = 'ALL'; document.getElementById('filterSearch').value = '';
      renderAll();
    });
    document.getElementById('simInitSelect').addEventListener('change', function (e) { state.sim.shockInitId = e.target.value; renderAll(); });
    document.getElementById('simDelayRange').addEventListener('input', function (e) { state.sim.extraDelayMonths = Number(e.target.value); renderAll(); });
    document.getElementById('simBudgetRange').addEventListener('input', function (e) { state.sim.budgetVariancePct = Number(e.target.value); renderAll(); });
    document.getElementById('simAdkarRange').addEventListener('input', function (e) { state.sim.adkarShockPts = Number(e.target.value); renderAll(); });
    document.querySelectorAll('.preset-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = btn.getAttribute('data-preset');
        if (p === 'p1') state.sim = { shockInitId: 'INIT-01', extraDelayMonths: 4, budgetVariancePct: 0, adkarShockPts: 0 };
        else if (p === 'p2') state.sim = { shockInitId: 'INIT-02', extraDelayMonths: 3, budgetVariancePct: 15, adkarShockPts: 0 };
        else if (p === 'p3') state.sim = { shockInitId: 'INIT-10', extraDelayMonths: 2, budgetVariancePct: 0, adkarShockPts: -20 };
        document.getElementById('simInitSelect').value = state.sim.shockInitId;
        document.getElementById('simDelayRange').value = state.sim.extraDelayMonths;
        document.getElementById('simBudgetRange').value = state.sim.budgetVariancePct;
        document.getElementById('simAdkarRange').value = state.sim.adkarShockPts;
        renderAll();
      });
    });
    document.getElementById('btnResetSimTab').addEventListener('click', resetSim);
    document.getElementById('btnResetSimBanner').addEventListener('click', resetSim);
    document.querySelectorAll('#portfolioTable th[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-sort');
        if (state.sort.key === k) state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc'; else { state.sort.key = k; state.sort.dir = 'asc'; }
        renderAll();
      });
    });
    document.getElementById('raidTypeFilter').addEventListener('change', function (e) { state.raidType = e.target.value; renderAll(); });
    document.getElementById('initDrawerBackdrop').addEventListener('click', function (e) { if (e.target === e.currentTarget) closeDrawer(); });
    document.getElementById('btnFlashReport').addEventListener('click', openFlashReport);
    document.getElementById('flashModal').addEventListener('click', function (e) { if (e.target === e.currentTarget) closeFlashReport(); });
  }

  applyTheme(state.theme);
  applyTranslations();
  applyViewMode();
  initEarthArt(Engine.computePortfolio(data, state.filters, getSimState()));
  bindEvents();
  renderAll({ animateKpis: true });
  if (root.VROMotion) root.VROMotion.animateEntrance();
}(typeof self !== 'undefined' ? self : this));
