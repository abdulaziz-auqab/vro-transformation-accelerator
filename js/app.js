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
    tab: 'overview',
    filters: { pillarId: 'ALL', stage: 'ALL', rag: 'ALL', search: '' },
    sim: { shockInitId: 'INIT-01', extraDelayMonths: 0, budgetVariancePct: 0, adkarShockPts: 0 },
    sort: { key: 'id', dir: 'asc' },
    raidType: 'ALL',
    raidCell: null
  };

  var REGION_CITIES = {
    R01: 'الرياض', R02: 'مكة', R03: 'جدة', R04: 'الدمام', R05: 'الأحساء',
    R06: 'بريدة', R07: 'المدينة المنورة', R08: 'الطائف', R09: 'أبها', R10: 'تبوك',
    R11: 'حائل', R12: 'جيزان', R13: 'نجران', R14: 'الباحة', R15: 'سكاكا', R16: 'عرعر'
  };
  var earthHero = null;

  function buildGlobeEvents(model) {
    return (model.regions || []).map(function (r) {
      return {
        id: r.id,
        city: REGION_CITIES[r.id] || 'الرياض',
        title: (state.lang === 'ar' ? r.name_ar : r.name_en) + ' · ' + r.avgScore,
        sub: (state.lang === 'ar' ? 'جاهزية ADKAR ' : 'ADKAR ') + r.avgScore + ' · Blk: ' + r.blockingStage
      };
    });
  }

  function initGlobe() {
    var host = document.getElementById('earthGlobe');
    if (!host || !root.EarthHero) return;
    earthHero = root.EarthHero.create(host, {
      assets: 'assets/earth/',
      view: 'header',
      mode: 'live',
      border: true,
      cities: 'major',
      labels: true,
      drag: true,
      wheel: false,
      intro: 'subtle',
      pulse: true,
      poster: 'assets/hero-riyadh-vro.jpg',
      events: [],
      onEvent: function (ev) {
        if (!ev) return;
        if (earthHero) {
          earthHero.go(ev.city);
          earthHero.select(ev.id);
        }
      }
    });
    if (!earthHero || !earthHero.ok) earthHero = null;
  }

  function syncGlobePins(model) {
    if (!earthHero) return;
    earthHero.setEvents(buildGlobeEvents(model));
  }

  function t(key) { return I18n.t(state.lang, key); }
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function field(obj, base) {
    return obj[base + '_' + state.lang] || obj[base + '_en'] || '';
  }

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

  function scoreChip(val) {
    var cls = val >= 75 ? 'sc-hi' : (val >= 58 ? 'sc-mid' : 'sc-lo');
    return '<span class="score-chip num ' + cls + '">' + val + '</span>';
  }

  function sparkSvg(vals, strokeCol) {
    var w = 140, h = 26, maxV = Math.max.apply(null, vals) || 1, minV = Math.min.apply(null, vals);
    var span = Math.max(0.1, maxV - minV);
    var d = vals.map(function (v, idx) {
      var x = (idx / Math.max(1, vals.length - 1)) * (w - 4) + 2;
      var y = h - 3 - ((v - minV) / span) * (h - 6);
      return (idx === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    var area = d + ' L' + (w - 2) + ',' + (h - 2) + ' L2,' + (h - 2) + ' Z';
    return '<svg class="kpi-spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' +
      '<path d="' + area + '" fill="' + strokeCol + '" fill-opacity="0.14"/>' +
      '<path d="' + d + '" fill="none" stroke="' + strokeCol + '" stroke-width="2" stroke-linecap="round"/>' +
    '</svg>';
  }

  function populateStaticControls() {
    var pSel = document.getElementById('filterPillar');
    var pPrev = state.filters.pillarId;
    pSel.innerHTML = '<option value="ALL">' + esc(t('allPillars')) + '</option>' +
      data.pillars.map(function (p) {
        return '<option value="' + p.id + '">' + esc(p.id + ' · ' + field(p, 'name')) + '</option>';
      }).join('');
    pSel.value = pPrev;

    var sSel = document.getElementById('filterStage');
    var sPrev = state.filters.stage;
    sSel.innerHTML = '<option value="ALL">' + esc(t('allStages')) + '</option>' +
      ['L1', 'L2', 'L3', 'L4', 'L5'].map(function (st) {
        return '<option value="' + st + '">' + st + '</option>';
      }).join('');
    sSel.value = sPrev;

    var rSel = document.getElementById('filterRag');
    var rPrev = state.filters.rag;
    rSel.innerHTML = '<option value="ALL">' + esc(t('allRag')) + '</option>' +
      '<option value="Green">' + esc(t('ragGreen')) + '</option>' +
      '<option value="Amber">' + esc(t('ragAmber')) + '</option>' +
      '<option value="Red">' + esc(t('ragRed')) + '</option>';
    rSel.value = rPrev;

    var simSel = document.getElementById('simInitSelect');
    var simPrev = state.sim.shockInitId;
    simSel.innerHTML = data.initiatives.map(function (i) {
      return '<option value="' + i.id + '">' + esc(i.id + ' — ' + field(i, 'title')) + '</option>';
    }).join('');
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
    document.getElementById('trustUpdated').textContent = state.lang === 'ar' ? 'آخر تحديث: 2026-12-13' : 'Last updated: 2026-12-13';
    document.getElementById('trustSource').textContent = state.lang === 'ar' ? 'المصدر: بيانات محاكاة استرشادية (15 مبادرة · 16 منطقة)' : 'Source: Illustrative / Synthetic KSA Dataset (15 Initiatives · 16 Directorates)';
    document.getElementById('trustCadence').textContent = state.lang === 'ar' ? 'الدورية: أسبوعي للجنة التوجيهية · بوابات L0–L5' : 'Cadence: Weekly SteerCo · L0–L5 Governance';
    document.getElementById('btnExportCsv').textContent = state.lang === 'ar' ? 'تنزيل CSV' : 'Download CSV';
    document.getElementById('footerDisclaimer').textContent = field(data.meta, 'disclaimer');
    document.getElementById('filterSearch').placeholder = state.lang === 'ar' ? 'ابحث مثل INIT-01 أو ADKAR...' : 'Search INIT-01, ADKAR, Spend...';

    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      var txt = t(k);
      if (typeof txt === 'string') el.textContent = txt;
    });
    populateStaticControls();
  }

  function renderKpis(model) {
    var k = model.kpis;
    var cards = [
      {
        label: t('kpiTarget'), unit: 'SAR', num: k.targetTotalM.toFixed(1) + 'M', cls: '',
        sub: t('kpiTargetSub'), right: k.count + (state.lang === 'ar' ? ' مبادرة' : ' init.'),
        spark: [120, 142, 158, 171, 180, k.targetTotalM], col: '#1D4ED8'
      },
      {
        label: t('kpiCommitted'), unit: 'SAR', num: k.l3TotalM.toFixed(1) + 'M', cls: '',
        sub: t('kpiCommittedSub'), right: (k.targetTotalM ? Math.round((k.l3TotalM / k.targetTotalM) * 100) : 0) + '%',
        spark: [88, 102, 118, 130, 142, k.l3TotalM], col: '#0B2545'
      },
      {
        label: t('kpiRunRate'), unit: 'SAR', num: k.l4TotalM.toFixed(1) + 'M', cls: model.isSimActive ? 'amber' : '',
        sub: t('kpiRunRateSub'), right: k.runRateCoveragePct + '%',
        spark: [40, 62, 79, 95, 110, k.l4TotalM], col: model.isSimActive ? '#B45309' : '#1D4ED8'
      },
      {
        label: t('kpiAudited'), unit: 'SAR', num: k.l5TotalM.toFixed(1) + 'M', cls: 'emerald',
        sub: t('kpiAuditedSub'), right: k.realizationRatePct + '%',
        spark: [15, 22, 31, 42, 51, k.l5TotalM], col: '#0D6E5B'
      },
      {
        label: t('kpiRisk'), unit: 'SAR', num: k.simValueAtRiskM.toFixed(1) + 'M', cls: k.simValueAtRiskM > 22 ? 'crimson' : 'amber',
        sub: t('kpiRiskSub'), right: 'ROI ' + k.portfolioRoi.toFixed(2) + 'x',
        spark: [14, 15, 18, 16, 17, k.simValueAtRiskM], col: '#B91C1C'
      }
    ];

    document.getElementById('kpiGrid').innerHTML = cards.map(function (c) {
      return '<article class="kpi-card">' +
        '<div class="kpi-top"><span class="kpi-label">' + esc(c.label) + '</span><span class="kpi-period">Q4 2026</span></div>' +
        '<div class="kpi-val-row"><span class="kpi-unit">' + esc(c.unit) + '</span><span class="kpi-num num ' + c.cls + '">' + esc(c.num) + '</span></div>' +
        sparkSvg(c.spark, c.col) +
        '<div class="kpi-sub"><span>' + esc(c.sub) + '</span><strong class="num">' + esc(c.right) + '</strong></div>' +
      '</article>';
    }).join('');
  }

  function renderOverviewTable(model) {
    var topRows = model.initiatives.slice().sort(function (a, b) { return b.targetValueM - a.targetValueM; }).slice(0, 8);
    document.getElementById('overviewTable').innerHTML =
      '<table><thead><tr><th>ID</th><th>' + esc(t('colInitiative')) + '</th><th>' + esc(t('colStage')) + '</th><th>' + esc(t('colTarget')) + '</th><th>' + esc(t('colL4')) + '</th><th>L5 Progress</th><th>' + esc(t('colDelay')) + '</th><th>' + esc(t('colRag')) + '</th></tr></thead><tbody>' +
      topRows.map(function (it) {
        var pct = Math.min(100, Math.round((it.simL5AuditedM / Math.max(0.1, it.targetValueM)) * 100));
        return '<tr class="ov-row" data-id="' + it.id + '" style="cursor:pointer;">' +
          '<td class="num"><strong>' + it.id + '</strong></td>' +
          '<td><strong>' + esc(field(it, 'title')) + '</strong></td>' +
          '<td><span class="badge badge-navy">' + it.stage + '</span></td>' +
          '<td class="num">' + it.targetValueM.toFixed(1) + 'M</td>' +
          '<td class="num">' + it.simL4RunRateM.toFixed(1) + 'M</td>' +
          '<td><div class="meter-track"><div class="meter-fill" style="width:' + pct + '%;"></div></div><span class="num">' + pct + '%</span></td>' +
          '<td class="num">' + it.totalDelayMonths + ' ' + t('monthsShort') + '</td>' +
          '<td>' + ragBadge(it.simRag) + '</td>' +
        '</tr>';
      }).join('') + '</tbody></table>';

    document.querySelectorAll('.ov-row').forEach(function (el) {
      el.addEventListener('click', function () { openDrawer(el.getAttribute('data-id')); });
    });

    // Update dynamic CSV export Data URI
    var csvLines = ['ID,Title,Pillar,Stage,Target_SAR_M,L4_RunRate_M,L5_Audited_M,Delay_Mo,ADKAR,RAG'];
    model.initiatives.forEach(function (it) {
      csvLines.push([it.id, '"' + it.title_en.replace(/"/g, '""') + '"', it.pillarId, it.stage, it.targetValueM.toFixed(1), it.simL4RunRateM.toFixed(1), it.simL5AuditedM.toFixed(1), it.totalDelayMonths, Math.round(it.simAdkarAvg), it.simRag].join(','));
    });
    document.getElementById('btnExportCsv').setAttribute('href', 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvLines.join('\n')));
  }

  function renderValueTree(model) {
    var container = document.getElementById('valueTree');
    container.innerHTML = model.pillars.map(function (p) {
      var itemsHtml = p.initiatives.map(function (it) {
        return '<div class="pillar-init-item" data-id="' + it.id + '">' +
          '<div class="pillar-init-top"><span>' + it.id + ' · ' + it.stage + '</span>' + ragBadge(it.simRag) + '</div>' +
          '<div class="pillar-init-name">' + esc(field(it, 'title')) + '</div>' +
          '<div class="pillar-init-meta"><span class="num">' + it.targetValueM.toFixed(1) + 'M</span><span class="num">L4: ' + it.simL4RunRateM.toFixed(1) + 'M</span></div>' +
        '</div>';
      }).join('');
      return '<div class="pillar-col"><div class="pillar-col-head"><div class="pillar-col-title">' + esc(p.id + ' · ' + field(p, 'name')) + '</div><div class="pillar-col-val num">' + p.targetM.toFixed(1) + 'M</div></div><div style="font-size:var(--p-fs-xs);color:var(--s-muted);margin-bottom:4px;">' + esc(field(p, 'strategicObjective')) + '</div>' + itemsHtml + '</div>';
    }).join('');
    container.querySelectorAll('.pillar-init-item').forEach(function (el) {
      el.addEventListener('click', function () { openDrawer(el.getAttribute('data-id')); });
    });
  }

  function renderPortfolioTable(model) {
    var rows = model.initiatives.slice().sort(function (a, b) {
      var k = state.sort.key, va = k === 'title' ? field(a, 'title') : a[k], vb = k === 'title' ? field(b, 'title') : b[k];
      if (typeof va === 'number' && typeof vb === 'number') return state.sort.dir === 'asc' ? va - vb : vb - va;
      return state.sort.dir === 'asc' ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
    });
    document.getElementById('portfolioBody').innerHTML = rows.map(function (it) {
      var delayStr = it.totalDelayMonths + ' ' + t('monthsShort') + (it.addedDelayMonths > 0 ? ' (+' + it.addedDelayMonths + ')' : '');
      return '<tr>' +
        '<td class="num"><strong>' + it.id + '</strong></td>' +
        '<td><strong>' + esc(field(it, 'title')) + '</strong><br><span style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + esc(field(it, 'owner')) + '</span></td>' +
        '<td class="num">' + it.pillarId + '</td>' +
        '<td><span class="badge badge-navy">' + it.stage + '</span></td>' +
        '<td class="num">' + it.targetValueM.toFixed(1) + 'M</td>' +
        '<td class="num">' + it.simL4RunRateM.toFixed(1) + 'M</td>' +
        '<td class="num">' + it.simL5AuditedM.toFixed(1) + 'M</td>' +
        '<td class="num">' + esc(delayStr) + '</td>' +
        '<td>' + scoreChip(Math.round(it.simAdkarAvg)) + '</td>' +
        '<td>' + ragBadge(it.simRag) + '</td>' +
        '<td><button type="button" class="btn btn-ghost btn-sm inspect-btn" data-id="' + it.id + '">' + esc(t('inspectBtn')) + '</button></td>' +
      '</tr>';
    }).join('');
    document.querySelectorAll('.inspect-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { openDrawer(btn.getAttribute('data-id')); });
    });
  }

  function renderSimulatorTab(model) {
    var baseModel = Engine.computePortfolio(data, state.filters, {});
    var bk = baseModel.kpis, sk = model.kpis;
    document.getElementById('simDelayVal').textContent = '+' + state.sim.extraDelayMonths + ' ' + t('monthsShort');
    document.getElementById('simBudgetVal').textContent = (state.sim.budgetVariancePct >= 0 ? '+' : '') + state.sim.budgetVariancePct + '%';
    document.getElementById('simAdkarVal').textContent = state.sim.adkarShockPts + ' pts';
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
      '<table><thead><tr><th>Metric</th><th>' + esc(t('simBaseCol')) + '</th><th>' + esc(t('simStressCol')) + '</th><th>' + esc(t('simDeltaCol')) + '</th></tr></thead><tbody>' +
      metrics.map(function (m) {
        var dNum = parseFloat(m.delta), cls = '';
        if ((m.badIfNeg && dNum < 0) || (m.badIfPos && dNum > 0)) cls = 'color:var(--s-danger);font-weight:700;';
        else if (dNum !== 0) cls = 'color:var(--s-accent);font-weight:700;';
        return '<tr><td>' + esc(m.label) + '</td><td class="num">' + esc(m.base) + '</td><td class="num"><strong>' + esc(m.sim) + '</strong></td><td class="num" style="' + cls + '">' + esc((dNum > 0 && !String(m.delta).startsWith('+') ? '+' : '') + m.delta) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderRaidAndRegions(model) {
    var raidList = model.raid.filter(function (r) {
      if (state.raidType !== 'ALL' && r.type !== state.raidType) return false;
      if (state.raidCell && (r.likelihood + '-' + r.impact) !== state.raidCell) return false;
      return true;
    });
    document.getElementById('raidFilterInfo').textContent = state.raidCell
      ? (state.lang === 'ar' ? 'مصفى على الخلية ' + state.raidCell : 'Filtered by cell ' + state.raidCell) : '';

    Charts.renderHeatmap(document.getElementById('heatmapChart'), model.raid, state.lang, state.raidCell, function (cell) {
      state.raidCell = state.raidCell === cell ? null : cell;
      renderRaidAndRegions(model);
    });

    document.getElementById('raidTableContainer').innerHTML =
      '<table><thead><tr><th>ID</th><th>Type</th><th>Title &amp; Mitigation</th><th>Init</th><th>L×I</th><th>Esc.</th></tr></thead><tbody>' +
      raidList.map(function (r) {
        var sevCls = r.severity >= 15 ? 'badge-red' : (r.severity >= 8 ? 'badge-amber' : 'badge-green');
        return '<tr><td class="num"><strong>' + r.id + '</strong></td><td><span class="badge badge-slate">' + esc(r.type) + '</span></td>' +
          '<td><strong>' + esc(field(r, 'title')) + '</strong><br><span style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + esc(field(r, 'mitigation')) + '</span></td>' +
          '<td class="num">' + r.initiativeId + '</td><td><span class="badge num ' + sevCls + '">' + r.likelihood + '×' + r.impact + '=' + r.severity + '</span></td>' +
          '<td><span class="badge ' + (r.escalation === 'SteerCo' ? 'badge-red' : 'badge-navy') + '">' + esc(r.escalation) + '</span></td></tr>';
      }).join('') + '</tbody></table>';

    var adkarNames = t('adkarNames');
    document.getElementById('regionsTableContainer').innerHTML =
      '<table><thead><tr><th>#</th><th>' + esc(t('colRegion')) + '</th><th>A</th><th>D</th><th>K</th><th>Ab</th><th>R</th><th>' + esc(t('colAvg')) + '</th><th>' + esc(t('colBlocking')) + '</th><th>' + esc(t('colActiveInits')) + '</th></tr></thead><tbody>' +
      model.regions.map(function (reg) {
        return '<tr><td class="num">' + reg.id + '</td><td><strong>' + esc(field(reg, 'name')) + '</strong></td>' +
          '<td>' + scoreChip(reg.A) + '</td><td>' + scoreChip(reg.D) + '</td><td>' + scoreChip(reg.K) + '</td><td>' + scoreChip(reg.Ab) + '</td><td>' + scoreChip(reg.R) + '</td>' +
          '<td class="num"><strong>' + reg.avgScore + '</strong></td>' +
          '<td><span class="badge ' + (reg.blockingScore < 55 ? 'badge-red' : 'badge-amber') + '">' + esc(adkarNames[reg.blockingStage] || reg.blockingStage) + ' (' + reg.blockingScore + ')</span></td>' +
          '<td class="num">' + reg.initiativesActive + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderMethodology() {
    document.getElementById('stageGatesTable').innerHTML =
      '<table><thead><tr><th>Gate</th><th>Stage Name</th><th>Sign-Off Authority</th><th>Exit Criteria</th></tr></thead><tbody>' +
      data.stageGates.map(function (g) {
        return '<tr><td><span class="badge badge-navy">' + g.code + '</span></td><td><strong>' + esc(field(g, 'name')) + '</strong></td><td>' + esc(field(g, 'signOff')) + '</td><td>' + esc(field(g, 'criteria')) + '</td></tr>';
      }).join('') + '</tbody></table>';
    document.getElementById('formulaList').innerHTML = t('methFormulaList').map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('');
    document.getElementById('authorCardTitle').textContent = t('authorCardTitle');
    document.getElementById('authorSummary').textContent = t('authorSummary');
    document.getElementById('disclaimerBox').textContent = field(data.meta, 'disclaimer');
  }

  function openDrawer(initId) {
    var model = Engine.computePortfolio(data, {}, state.sim);
    var it = model.allInitiatives.find(function (x) { return x.id === initId; });
    if (!it) return;
    var downstream = model.dependents[it.id] || [];
    var adkarNames = t('adkarNames');
    var stages = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5'], currIdx = stages.indexOf(it.stage);

    var html = '<div class="drawer-head"><div><div class="badge badge-navy" style="margin-bottom:6px;">' + it.id + ' · ' + it.pillarId + ' · ' + it.stage + '</div>' +
      '<h3 style="margin:0;color:var(--s-ink);font-size:var(--p-fs-lg);">' + esc(field(it, 'title')) + '</h3>' +
      '<div style="font-size:var(--p-fs-xs);color:var(--s-muted);margin-top:3px;">' + esc(field(it, 'owner')) + '</div></div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="closeDrawerBtn">' + esc(t('drawerClose')) + '</button></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerGateChecklist')) + '</h4><div style="display:flex;gap:6px;flex-wrap:wrap;">' +
      stages.map(function (st, idx) { return '<span class="badge ' + (idx <= currIdx ? 'badge-green' : 'badge-slate') + '">' + st + (idx <= currIdx ? ' ✓' : '') + '</span>'; }).join('') + '</div></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerAdkar')) + '</h4><div class="adkar-bars">' +
      Engine.ADKAR_KEYS.map(function (k) {
        var val = it.adkar[k], col = val >= 75 ? '#0D6E5B' : (val >= 58 ? '#B45309' : '#B91C1C');
        return '<div class="adkar-bar-row"><span>' + esc(adkarNames[k]) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + val + '%;background:' + col + ';"></div></div><strong class="num">' + val + '</strong></div>';
      }).join('') + '</div></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerDeps')) + '</h4><p style="margin:0;color:var(--s-muted);">' + (it.dependencies.length ? esc(it.dependencies.join(', ')) : esc(t('drawerNoDeps'))) + '</p></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerDownstream')) + '</h4><p style="margin:0;color:var(--s-muted);">' + (downstream.length ? esc(downstream.join(', ')) : esc(t('drawerNoDownstream'))) + '</p></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerBlocker')) + '</h4><p style="margin:0;padding:10px;background:var(--s-warning-bg);border-radius:6px;color:var(--s-ink);">' + esc(field(it, 'blocker')) + '</p></div>';
    html += '<div class="drawer-section"><h4>' + esc(t('drawerSteerCoAsk')) + '</h4><p style="margin:0;padding:10px;background:var(--s-surface-accent);border-radius:6px;color:var(--s-brand);font-weight:600;">' + esc(field(it, 'steerCoAsk')) + '</p></div>';

    var drawer = document.getElementById('initDrawer');
    drawer.innerHTML = html;
    document.getElementById('initDrawerBackdrop').classList.add('open');
    if (root.VROMotion) root.VROMotion.animateDrawerOpen(drawer);
    document.getElementById('closeDrawerBtn').addEventListener('click', closeDrawer);
  }
  function closeDrawer() { document.getElementById('initDrawerBackdrop').classList.remove('open'); }

  function openFlashReport() {
    var model = Engine.computePortfolio(data, state.filters, state.sim);
    var k = model.kpis;
    var topDecisions = model.raid.filter(function (r) { return r.escalation === 'SteerCo'; }).slice(0, 3);
    var html = '<div class="modal-actions no-print"><strong style="color:var(--s-ink);font-size:var(--p-fs-md);">' + esc(t('flashTitle')) + '</strong>' +
      '<div style="display:flex;gap:8px;"><button type="button" class="btn btn-primary btn-sm" id="printFlashBtn">' + esc(t('flashPrint')) + '</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="closeFlashBtn">' + esc(t('flashClose')) + '</button></div></div>';
    html += '<div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid var(--s-accent);padding-bottom:8px;margin-bottom:12px;">' +
      '<div><h2 style="margin:0;color:var(--s-ink);font-size:var(--p-fs-lg);">' + esc(t('flashTitle')) + '</h2>' +
      '<div style="font-size:var(--p-fs-xs);color:var(--s-muted);">' + esc(field(data.meta, 'entity')) + ' · ' + data.meta.asOfDate + '</div></div>' +
      '<div style="font-size:var(--p-fs-xs);color:var(--s-muted);">Abdulaziz Auqab Alharbi</div></div>';
    html += '<p style="margin:0 0 12px;padding:10px 12px;background:var(--s-surface-alt);border-inline-start:4px solid var(--s-accent);font-weight:600;">' + esc(field(model, 'headline')) + '</p>';
    html += '<div class="flash-grid">' +
      '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiTarget')) + '</div><div class="kpi-num num" style="font-size:var(--p-fs-lg);">SAR ' + k.targetTotalM.toFixed(1) + 'M</div></div>' +
      '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiRunRate')) + '</div><div class="kpi-num num" style="font-size:var(--p-fs-lg);">SAR ' + k.l4TotalM.toFixed(1) + 'M</div></div>' +
      '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiAudited')) + '</div><div class="kpi-num num emerald" style="font-size:var(--p-fs-lg);">SAR ' + k.l5TotalM.toFixed(1) + 'M</div></div>' +
      '<div class="flash-box"><div class="kpi-label">' + esc(t('kpiRisk')) + '</div><div class="kpi-num num crimson" style="font-size:var(--p-fs-lg);">SAR ' + k.simValueAtRiskM.toFixed(1) + 'M</div></div></div>';
    html += '<h3 style="margin:0 0 8px;font-size:var(--p-fs-sm);color:var(--s-ink);">' + esc(t('flashTopDecisions')) + '</h3><ol style="margin:0;padding-inline-start:20px;display:grid;gap:6px;">' +
      topDecisions.map(function (d) { return '<li><strong>[' + d.initiativeId + '] ' + esc(field(d, 'title')) + '</strong> — ' + esc(field(d, 'mitigation')) + '</li>'; }).join('') + '</ol>';
    document.getElementById('flashModalContent').innerHTML = html;
    document.getElementById('flashModal').classList.add('open');
    document.getElementById('closeFlashBtn').addEventListener('click', function () { document.getElementById('flashModal').classList.remove('open'); });
    document.getElementById('printFlashBtn').addEventListener('click', function () { window.print(); });
  }

  function renderAll() {
    var model = Engine.computePortfolio(data, state.filters, state.sim);
    var banner = document.getElementById('answerBanner');
    banner.classList.toggle('sim-active', model.isSimActive);
    document.getElementById('simActiveTag').style.display = model.isSimActive ? 'inline-flex' : 'none';
    document.getElementById('btnResetSimBanner').style.display = model.isSimActive ? 'inline-flex' : 'none';
    document.getElementById('answerText').textContent = field(model, 'headline');

    renderKpis(model);
    Charts.renderWaterfall(document.getElementById('waterfallChart'), model, state.lang);
    Charts.renderTrajectory(document.getElementById('trajectoryChart'), model, state.horizonMonths);
    Charts.renderPillarDonut(document.getElementById('pillarDonutChart'), model, state.lang);
    Charts.renderRiskMatrix(document.getElementById('riskMatrixChart'), model, state.lang, openDrawer);
    Charts.renderAdkarMatrix(document.getElementById('adkarMatrixChart'), model, state.lang, function (rid) {
      var cName = REGION_CITIES[rid];
      if (earthHero && cName) {
        earthHero.go(cName);
        earthHero.select(rid);
        document.querySelector('.globe-stage').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
    syncGlobePins(model);
    Charts.renderFunnel(document.getElementById('funnelChart'), model, state.filters.stage, state.lang, function (clickedStage) {
      state.filters.stage = state.filters.stage === clickedStage ? 'ALL' : clickedStage;
      document.getElementById('filterStage').value = state.filters.stage;
      renderAll();
    });
    renderOverviewTable(model);
    renderValueTree(model);
    renderPortfolioTable(model);
    renderSimulatorTab(model);
    renderRaidAndRegions(model);
    renderMethodology();
    if (root.VROMotion) {
      root.VROMotion.animateChartBars(document.getElementById('tab-overview'));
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
    document.getElementById('btnThemeToggle').addEventListener('click', function () {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('btnViewHeader').addEventListener('click', function () { if (earthHero) { earthHero.select(null); earthHero.go('header'); } });
    document.getElementById('btnViewKsa').addEventListener('click', function () { if (earthHero) { earthHero.select(null); earthHero.go('ksa'); } });
    document.getElementById('btnViewGlobe').addEventListener('click', function () { if (earthHero) { earthHero.select(null); earthHero.go('globe'); } });
    document.getElementById('btnLangToggle').addEventListener('click', function () {
      state.lang = state.lang === 'en' ? 'ar' : 'en';
      applyTranslations();
      renderAll();
    });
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
        document.querySelectorAll('.tab-btn').forEach(function (b) {
          var act = b === btn;
          b.classList.toggle('active', act);
          b.setAttribute('aria-selected', act ? 'true' : 'false');
        });
        document.querySelectorAll('.tab-panel').forEach(function (p) {
          var isAct = p.id === 'tab-' + state.tab;
          p.classList.toggle('active', isAct);
          if (isAct && root.VROMotion) root.VROMotion.animateTabSwitch(p);
        });
      });
    });

    document.getElementById('filterPillar').addEventListener('change', function (e) { state.filters.pillarId = e.target.value; renderAll(); });
    document.getElementById('filterStage').addEventListener('change', function (e) { state.filters.stage = e.target.value; renderAll(); });
    document.getElementById('filterRag').addEventListener('change', function (e) { state.filters.rag = e.target.value; renderAll(); });
    document.getElementById('filterSearch').addEventListener('input', function (e) { state.filters.search = e.target.value; renderAll(); });
    document.getElementById('btnResetFilters').addEventListener('click', function () {
      state.filters = { pillarId: 'ALL', stage: 'ALL', rag: 'ALL', search: '' };
      document.getElementById('filterPillar').value = 'ALL';
      document.getElementById('filterStage').value = 'ALL';
      document.getElementById('filterRag').value = 'ALL';
      document.getElementById('filterSearch').value = '';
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
        var key = th.getAttribute('data-sort');
        if (state.sort.key === key) state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
        else { state.sort.key = key; state.sort.dir = 'asc'; }
        renderAll();
      });
    });
    document.getElementById('raidTypeFilter').addEventListener('change', function (e) { state.raidType = e.target.value; renderAll(); });
    document.getElementById('initDrawerBackdrop').addEventListener('click', function (e) { if (e.target === e.currentTarget) closeDrawer(); });
    document.getElementById('btnFlashReport').addEventListener('click', openFlashReport);
    document.getElementById('flashModal').addEventListener('click', function (e) { if (e.target === e.currentTarget) e.currentTarget.classList.remove('open'); });
  }

  applyTheme(state.theme);
  applyTranslations();
  initGlobe();
  bindEvents();
  renderAll();
  if (root.VROMotion) root.VROMotion.animateEntrance();
}(typeof self !== 'undefined' ? self : this));
