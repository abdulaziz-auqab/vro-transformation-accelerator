(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.VROEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STAGE_ORDER = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5'];
  var ADKAR_KEYS = ['A', 'D', 'K', 'Ab', 'R'];

  function round1(n) { return Math.round((n + Number.EPSILON) * 10) / 10; }
  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

  function avgAdkar(adkar) {
    if (!adkar) return 0;
    var sum = 0;
    for (var i = 0; i < ADKAR_KEYS.length; i++) {
      sum += Number(adkar[ADKAR_KEYS[i]] || 0);
    }
    return round1(sum / ADKAR_KEYS.length);
  }

  function blockingAdkarStage(adkar) {
    var minKey = 'A';
    var minVal = Infinity;
    for (var i = 0; i < ADKAR_KEYS.length; i++) {
      var k = ADKAR_KEYS[i];
      var v = Number(adkar[k] || 0);
      if (v < minVal) {
        minVal = v;
        minKey = k;
      }
    }
    return { stage: minKey, score: minVal };
  }

  /**
   * Checks that the initiative dependency graph is strictly acyclic (DAG)
   * and returns topological order.
   */
  function topologicalSort(initiatives) {
    var inDegree = {};
    var dependents = {};
    var byId = {};
    initiatives.forEach(function (init) {
      byId[init.id] = init;
      inDegree[init.id] = 0;
      dependents[init.id] = [];
    });
    initiatives.forEach(function (init) {
      (init.dependencies || []).forEach(function (depId) {
        if (!byId[depId]) return;
        dependents[depId].push(init.id);
        inDegree[init.id] += 1;
      });
    });

    var queue = [];
    Object.keys(inDegree).forEach(function (id) {
      if (inDegree[id] === 0) queue.push(id);
    });

    var order = [];
    while (queue.length > 0) {
      var u = queue.shift();
      order.push(u);
      dependents[u].forEach(function (v) {
        inDegree[v] -= 1;
        if (inDegree[v] === 0) queue.push(v);
      });
    }

    return {
      isDag: order.length === initiatives.length,
      order: order,
      dependents: dependents,
      byId: byId
    };
  }

  /**
   * Propagates delay shock across downstream dependents via BFS over the DAG.
   * Each downstream tier inherits ceil(upstreamAddedDelay * 0.75), minimum 1 month.
   */
  function simulateCascade(initiatives, shockInitId, extraDelayMonths) {
    var graph = topologicalSort(initiatives);
    var addedDelay = {};
    var cascadeDepth = {};
    var cascadeFrom = {};

    initiatives.forEach(function (init) {
      addedDelay[init.id] = 0;
      cascadeDepth[init.id] = -1;
      cascadeFrom[init.id] = null;
    });

    var extra = Math.max(0, Number(extraDelayMonths || 0));
    if (shockInitId && graph.byId[shockInitId] && extra > 0) {
      addedDelay[shockInitId] = extra;
      cascadeDepth[shockInitId] = 0;
      cascadeFrom[shockInitId] = shockInitId;
      var queue = [shockInitId];

      while (queue.length > 0) {
        var u = queue.shift();
        var nextAdd = Math.max(1, Math.ceil(addedDelay[u] * 0.75));
        graph.dependents[u].forEach(function (v) {
          if (nextAdd > addedDelay[v]) {
            addedDelay[v] = nextAdd;
            cascadeDepth[v] = cascadeDepth[u] + 1;
            cascadeFrom[v] = u;
            queue.push(v);
          }
        });
      }
    }

    return {
      isDag: graph.isDag,
      dependents: graph.dependents,
      addedDelay: addedDelay,
      cascadeDepth: cascadeDepth,
      cascadeFrom: cascadeFrom
    };
  }

  function computePortfolio(data, filters, simState) {
    filters = filters || {};
    simState = simState || {};

    var shockInitId = simState.shockInitId || null;
    var extraDelayMonths = Math.max(0, Math.min(6, Number(simState.extraDelayMonths || 0)));
    var budgetVariancePct = Math.max(-15, Math.min(30, Number(simState.budgetVariancePct || 0)));
    var adkarShockPts = Math.max(-30, Math.min(0, Number(simState.adkarShockPts || 0)));
    var applyDecisionSim = !!simState.applyDecisionSim;
    var decisionOverrides = simState.decisionOverrides || {};
    var actionOverrides = simState.actionOverrides || {};
    var actualOverrides = simState.actualOverrides || {};

    // Precompute per-initiative decision simulation deltas when toggle is enabled
    var decDeltaByInit = {};
    (data.decisions || []).forEach(function (d) {
      var ov = decisionOverrides[d.id] || {};
      var recOpt = (d.options || []).find(function (o) { return o.recommended; }) || (d.options || [])[0];
      var selId = ov.selectedOptionId || (recOpt ? recOpt.id : null);
      var selOpt = (d.options || []).find(function (o) { return o.id === selId; }) || recOpt;
      if (!selOpt) return;
      var imp = selOpt.impact || { financialDeltaM: 0, scheduleDeltaMonths: 0, strategicDeltaPts: 0, confidencePct: 75 };
      if (!decDeltaByInit[d.initiativeId]) {
        decDeltaByInit[d.initiativeId] = { fin: 0, sched: 0, strat: 0, cost: 0 };
      }
      decDeltaByInit[d.initiativeId].fin += Number(imp.financialDeltaM || 0);
      decDeltaByInit[d.initiativeId].sched += Number(imp.scheduleDeltaMonths || 0);
      decDeltaByInit[d.initiativeId].strat += Number(imp.strategicDeltaPts || 0);
      decDeltaByInit[d.initiativeId].cost += Number(selOpt.costM || 0);
    });

    var cascade = simulateCascade(data.initiatives, shockInitId, extraDelayMonths);
    var budgetFactor = 1 + budgetVariancePct / 100;

    var allEnriched = data.initiatives.map(function (init) {
      var added = cascade.addedDelay[init.id] || 0;
      var decD = applyDecisionSim ? (decDeltaByInit[init.id] || { fin: 0, sched: 0, strat: 0, cost: 0 }) : { fin: 0, sched: 0, strat: 0, cost: 0 };
      var totalDelay = Math.max(0, round1(init.delayMonths + added + decD.sched));
      var baseAdkar = avgAdkar(init.adkar);
      var adkarPenalty = init.regionsImpacted >= 8 ? adkarShockPts : 0;
      var simAdkar = Math.max(0, Math.min(100, round1(baseAdkar + adkarPenalty + decD.strat)));

      // Annualized value erosion from added delay + regional adoption shock
      var baseDelayAtRisk = Math.min(init.targetValueM, round2((init.targetValueM / 12) * init.delayMonths));
      var addedDelayErosion = Math.min(init.targetValueM, round2((init.targetValueM / 12) * added));
      var adkarErosion = (adkarPenalty < 0)
        ? Math.min(init.targetValueM, round2((init.l4RunRateM || init.l3ApprovedM || init.targetValueM * 0.5) * (Math.abs(adkarPenalty) / 100) * 0.55))
        : 0;

      var simErosion = Math.min(init.targetValueM, round2(addedDelayErosion + adkarErosion));
      var rawL4 = init.l4RunRateM - Math.min(init.l4RunRateM, simErosion) + decD.fin;
      var simL4RunRateM = Math.max(0, Math.min(init.l3ApprovedM || init.targetValueM, round2(rawL4)));
      var simL5AuditedM = Math.max(0, Math.min(simL4RunRateM, round2(init.l5AuditedM - Math.min(init.l5AuditedM, simErosion * 0.65) + (decD.fin > 0 ? decD.fin * 0.35 : decD.fin * 0.5))));
      var totalValueAtRiskM = Math.max(0, Math.min(init.targetValueM, round2(baseDelayAtRisk + simErosion - decD.fin * 0.7)));
      var simBudgetM = round2(init.budgetM * budgetFactor + decD.cost);

      var simRag = init.rag;
      if (added > 0 || adkarPenalty <= -15 || applyDecisionSim) {
        if (totalDelay >= 4 || (simAdkar < 52 && init.stage !== 'L1')) {
          simRag = 'Red';
        } else if (totalDelay >= 2 || simAdkar < 68) {
          simRag = 'Amber';
        } else if (applyDecisionSim && totalDelay < 1.5 && simAdkar >= 65) {
          simRag = 'Green';
        }
      }

      return Object.assign({}, init, {
        addedDelayMonths: added,
        totalDelayMonths: totalDelay,
        cascadeDepth: cascade.cascadeDepth[init.id],
        cascadeFrom: cascade.cascadeFrom[init.id],
        baseAdkarAvg: baseAdkar,
        simAdkarAvg: simAdkar,
        baseDelayAtRiskM: baseDelayAtRisk,
        simErosionM: simErosion,
        valueAtRiskM: totalValueAtRiskM,
        simL4RunRateM: simL4RunRateM,
        simL5AuditedM: simL5AuditedM,
        simBudgetM: simBudgetM,
        simRag: simRag,
        realizationPct: init.targetValueM > 0 ? round1((simL5AuditedM / init.targetValueM) * 100) : 0,
        runRatePct: init.targetValueM > 0 ? round1((simL4RunRateM / init.targetValueM) * 100) : 0
      });
    });

    // Apply filters
    var pillarFilter = filters.pillarId || 'ALL';
    var stageFilter = filters.stage || 'ALL';
    var ragFilter = filters.rag || 'ALL';
    var search = (filters.search || '').trim().toLowerCase();

    var filtered = allEnriched.filter(function (item) {
      if (pillarFilter !== 'ALL' && item.pillarId !== pillarFilter) return false;
      if (stageFilter !== 'ALL' && item.stage !== stageFilter) return false;
      if (ragFilter !== 'ALL' && item.simRag !== ragFilter) return false;
      if (search) {
        var hay = (item.id + ' ' + item.title_en + ' ' + item.title_ar + ' ' + item.owner_en + ' ' + item.owner_ar).toLowerCase();
        if (hay.indexOf(search) === -1) return false;
      }
      return true;
    });

    // Aggregate metrics
    var targetTotal = 0;
    var l3Total = 0;
    var baseL4Total = 0;
    var l4Total = 0;
    var baseL5Total = 0;
    var l5Total = 0;
    var baseBudgetTotal = 0;
    var simBudgetTotal = 0;
    var spentTotal = 0;
    var baseValueAtRisk = 0;
    var simValueAtRisk = 0;
    var ragCounts = { Green: 0, Amber: 0, Red: 0 };
    var adkarSum = 0;
    var cascadeCount = 0;

    filtered.forEach(function (it) {
      targetTotal += it.targetValueM;
      l3Total += it.l3ApprovedM;
      baseL4Total += it.l4RunRateM;
      l4Total += it.simL4RunRateM;
      baseL5Total += it.l5AuditedM;
      l5Total += it.simL5AuditedM;
      baseBudgetTotal += it.budgetM;
      simBudgetTotal += it.simBudgetM;
      spentTotal += it.spentM;
      baseValueAtRisk += it.baseDelayAtRiskM;
      simValueAtRisk += it.valueAtRiskM;
      ragCounts[it.simRag] = (ragCounts[it.simRag] || 0) + 1;
      adkarSum += it.simAdkarAvg;
      if (it.addedDelayMonths > 0) cascadeCount += 1;
    });

    targetTotal = round2(targetTotal);
    l3Total = round2(l3Total);
    baseL4Total = round2(baseL4Total);
    l4Total = round2(l4Total);
    baseL5Total = round2(baseL5Total);
    l5Total = round2(l5Total);
    baseBudgetTotal = round2(baseBudgetTotal);
    simBudgetTotal = round2(simBudgetTotal);
    spentTotal = round2(spentTotal);
    baseValueAtRisk = round2(baseValueAtRisk);
    simValueAtRisk = round2(simValueAtRisk);

    var unapprovedGap = round2(targetTotal - l3Total);
    var executionLeakage = round2(l3Total - l4Total);
    var pendingAuditGap = round2(l4Total - l5Total);
    var realizationRatePct = targetTotal > 0 ? round1((l5Total / targetTotal) * 100) : 0;
    var runRateCoveragePct = targetTotal > 0 ? round1((l4Total / targetTotal) * 100) : 0;
    var portfolioRoi = simBudgetTotal > 0 ? round2(targetTotal / simBudgetTotal) : 0;
    var realizedRoi = simBudgetTotal > 0 ? round2(l4Total / simBudgetTotal) : 0;
    var avgPortfolioAdkar = filtered.length > 0 ? round1(adkarSum / filtered.length) : 0;

    var waterfall = [
      { key: 'target', type: 'total', start: 0, end: targetTotal, value: targetTotal },
      { key: 'unapproved', type: 'delta', start: l3Total, end: targetTotal, value: -unapprovedGap },
      { key: 'l3', type: 'subtotal', start: 0, end: l3Total, value: l3Total },
      { key: 'leakage', type: 'delta', start: l4Total, end: l3Total, value: -executionLeakage },
      { key: 'l4', type: 'subtotal', start: 0, end: l4Total, value: l4Total },
      { key: 'auditGap', type: 'delta', start: l5Total, end: l4Total, value: -pendingAuditGap },
      { key: 'l5', type: 'final', start: 0, end: l5Total, value: l5Total }
    ];

    // Stage-gate funnel buckets
    var stageMap = {};
    STAGE_ORDER.forEach(function (st) {
      stageMap[st] = { stage: st, count: 0, targetM: 0, committedM: 0, runRateM: 0, auditedM: 0 };
    });
    filtered.forEach(function (it) {
      var b = stageMap[it.stage];
      if (!b) return;
      b.count += 1;
      b.targetM = round2(b.targetM + it.targetValueM);
      b.committedM = round2(b.committedM + it.l3ApprovedM);
      b.runRateM = round2(b.runRateM + it.simL4RunRateM);
      b.auditedM = round2(b.auditedM + it.simL5AuditedM);
    });
    var funnel = STAGE_ORDER.map(function (st) { return stageMap[st]; });

    // Pillar rollups
    var pillarRollups = data.pillars.map(function (p) {
      var items = filtered.filter(function (it) { return it.pillarId === p.id; });
      var t = 0, l3 = 0, l4 = 0, l5 = 0, bud = 0, varisk = 0;
      items.forEach(function (it) {
        t += it.targetValueM;
        l3 += it.l3ApprovedM;
        l4 += it.simL4RunRateM;
        l5 += it.simL5AuditedM;
        bud += it.simBudgetM;
        varisk += it.valueAtRiskM;
      });
      return Object.assign({}, p, {
        initiativeCount: items.length,
        targetM: round2(t),
        l3M: round2(l3),
        l4M: round2(l4),
        l5M: round2(l5),
        simBudgetM: round2(bud),
        valueAtRiskM: round2(varisk),
        initiatives: items
      });
    });

    // Regions with simulated ADKAR shock
    var simRegions = (data.regions || []).map(function (r) {
      var adj = {};
      ADKAR_KEYS.forEach(function (k) {
        adj[k] = Math.max(0, Math.min(100, Math.round(r[k] + adkarShockPts)));
      });
      var avg = avgAdkar(adj);
      var blk = blockingAdkarStage(adj);
      return Object.assign({}, r, adj, {
        avgScore: avg,
        blockingStage: blk.stage,
        blockingScore: blk.score
      });
    });

    // Filtered RAID items
    var visibleIds = {};
    var allById = {};
    allEnriched.forEach(function (it) { allById[it.id] = it; });
    filtered.forEach(function (it) { visibleIds[it.id] = true; });
    var raidById = {};
    (data.raid || []).forEach(function (r) { raidById[r.id] = Object.assign({}, r, { severity: r.likelihood * r.impact }); });
    var filteredRaid = (data.raid || []).filter(function (r) {
      return visibleIds[r.initiativeId];
    }).map(function (r) {
      return raidById[r.id];
    }).sort(function (a, b) {
      return b.severity - a.severity;
    });

    // Enriched SteerCo Decisions & Closed-Loop Corrective Actions
    var allEnrichedActions = (data.correctiveActions || []).map(function (ca) {
      var init = allById[ca.initiativeId];
      var raid = raidById[ca.raidId];
      var ov = actionOverrides[ca.id] || {};
      var effStatus = ov.status || ca.status;
      var effProg = effStatus === 'Closed' ? 100 : (ov.status && ca.status === 'Closed' ? 50 : ca.progressPct);
      return Object.assign({}, ca, {
        initTitle_en: init ? init.title_en : '',
        initTitle_ar: init ? init.title_ar : '',
        initRag: init ? init.simRag : 'Amber',
        raidSeverity: raid ? raid.severity : 0,
        effectiveStatus: effStatus,
        effectiveProgressPct: effProg,
        isOverdue: effStatus === 'Overdue'
      });
    });
    var filteredActions = allEnrichedActions.filter(function (ca) {
      return visibleIds[ca.initiativeId];
    });

    var allEnrichedDecisions = (data.decisions || []).map(function (d) {
      var init = allById[d.initiativeId];
      var ov = decisionOverrides[d.id] || {};
      var recOpt = (d.options || []).find(function (o) { return o.recommended; }) || (d.options || [])[0];
      var recId = recOpt ? recOpt.id : null;
      var selId = ov.selectedOptionId || recId;
      var selOpt = (d.options || []).find(function (o) { return o.id === selId; }) || recOpt;
      var imp = (selOpt && selOpt.impact) ? selOpt.impact : { financialDeltaM: 0, scheduleDeltaMonths: 0, strategicDeltaPts: 0, confidencePct: 75 };
      var defReal = (d.postExecutionDefault && d.postExecutionDefault.actualRealizationPct) || 92;
      var actOv = actualOverrides[d.id] || {};
      var realizationPct = Math.max(40, Math.min(130, Number(actOv.realizationPct !== undefined ? actOv.realizationPct : defReal)));
      var effStatus = ov.status || d.status;
      var addedMo = init ? init.addedDelayMonths : 0;
      var simDelayCost = round2(d.delayImpactM * (1 + addedMo * 0.25));
      var linkedActs = allEnrichedActions.filter(function (ca) { return ca.decisionId === d.id; });
      var linkedClosed = linkedActs.filter(function (ca) { return ca.effectiveStatus === 'Closed'; }).length;
      return Object.assign({}, d, {
        initTitle_en: init ? init.title_en : '',
        initTitle_ar: init ? init.title_ar : '',
        initRag: init ? init.simRag : 'Amber',
        initDelayMonths: init ? init.totalDelayMonths : 0,
        downstreamCount: (cascade.dependents[d.initiativeId] || []).length,
        recommendedOptionId: recId,
        selectedOptionId: selId,
        selectedOption: selOpt,
        selectedImpact: {
          financialDeltaM: Number(imp.financialDeltaM || 0),
          scheduleDeltaMonths: Number(imp.scheduleDeltaMonths || 0),
          strategicDeltaPts: Number(imp.strategicDeltaPts || 0),
          costM: Number((selOpt && selOpt.costM) || 0),
          confidencePct: Number(imp.confidencePct || 75)
        },
        realizationPct: realizationPct,
        effectiveStatus: effStatus,
        simDelayImpactM: simDelayCost,
        linkedActionsTotal: linkedActs.length,
        linkedActionsClosed: linkedClosed
      });
    });
    var filteredDecisions = allEnrichedDecisions.filter(function (d) {
      return visibleIds[d.initiativeId];
    });

    // Dynamic aggregated impact across selected decision alternatives
    var selFinSum = 0, selCostSum = 0, selSchedSum = 0, selStratSum = 0, selConfSum = 0;
    filteredDecisions.forEach(function (d) {
      selFinSum += d.selectedImpact.financialDeltaM;
      selCostSum += d.selectedImpact.costM;
      selSchedSum += d.selectedImpact.scheduleDeltaMonths;
      selStratSum += d.selectedImpact.strategicDeltaPts;
      selConfSum += d.selectedImpact.confidencePct;
    });
    selFinSum = round2(selFinSum);
    selCostSum = round2(selCostSum);
    selSchedSum = round1(selSchedSum);
    selStratSum = round1(selStratSum);
    var avgConf = filteredDecisions.length > 0 ? Math.round(selConfSum / filteredDecisions.length) : 0;

    // Projected totals relative to baseline (un-applied) figures
    var refL4 = applyDecisionSim ? baseL4Total : l4Total;
    var refBud = applyDecisionSim ? baseBudgetTotal : simBudgetTotal;
    var refVar = applyDecisionSim ? baseValueAtRisk : simValueAtRisk;
    var projectedL4TotalM = Math.max(0, Math.min(l3Total, round2(refL4 + selFinSum)));
    var projectedL5TotalM = Math.max(0, Math.min(projectedL4TotalM, round2(l5Total + (selFinSum > 0 ? selFinSum * 0.35 : selFinSum * 0.5))));
    var projectedBudgetM = round2(refBud + selCostSum);
    var projectedRoi = projectedBudgetM > 0 ? round2(targetTotal / projectedBudgetM) : 0;
    var projectedAdkar = Math.max(0, Math.min(100, round1(avgPortfolioAdkar + (filtered.length > 0 ? (selStratSum / filtered.length) : 0))));
    var projectedValueAtRiskM = Math.max(0, round2(refVar - selFinSum * 0.7));

    var decisionImpact = {
      applied: applyDecisionSim,
      selectedFinancialDeltaM: selFinSum,
      selectedCostM: selCostSum,
      selectedNetFinancialM: round2(selFinSum - selCostSum),
      selectedScheduleDeltaMonths: selSchedSum,
      selectedStrategicDeltaPts: selStratSum,
      avgConfidencePct: avgConf,
      baseL4TotalM: refL4,
      projectedL4TotalM: projectedL4TotalM,
      projectedL5TotalM: projectedL5TotalM,
      baseBudgetM: refBud,
      projectedBudgetM: projectedBudgetM,
      projectedRoi: projectedRoi,
      projectedAdkar: projectedAdkar,
      projectedValueAtRiskM: projectedValueAtRiskM
    };

    // Post-Execution Decision Effectiveness (Expected vs. Actual)
    function computeEffMetrics(item) {
      var expF = Number(item.expectedFinancialM || 0);
      var actF = Number(item.actualFinancialM || 0);
      var expS = Number(item.expectedScheduleMonths || 0);
      var actS = Number(item.actualScheduleMonths || 0);
      var expSt = Number(item.expectedStrategicPts || 0);
      var actSt = Number(item.actualStrategicPts || 0);

      var finRatio = expF !== 0 ? Math.max(0, Math.min(1.3, actF / expF)) : 1;
      // Schedule: negative delta means recovered months (better when more negative)
      var schedRatio = expS < 0 ? Math.max(0, Math.min(1.3, actS / expS)) : (actS <= expS ? 1 : Math.max(0, 1 - (actS - expS) / 4));
      var stratRatio = expSt > 0 ? Math.max(0, Math.min(1.3, actSt / expSt)) : 1;
      var effPct = round1((finRatio * 0.50 + schedRatio * 0.25 + stratRatio * 0.25) * 100);
      var verdict = effPct >= 102 ? 'Exceeded' : (effPct >= 85 ? 'On Track' : 'Underperformed');

      return Object.assign({}, item, {
        financialVarianceM: round2(actF - expF),
        scheduleVarianceMonths: round1(actS - expS),
        strategicVariancePts: round1(actSt - expSt),
        effectivenessPct: effPct,
        verdict: verdict
      });
    }

    var effItems = [];
    (data.decisionReviews || []).forEach(function (rev) {
      if (!visibleIds[rev.initiativeId]) return;
      effItems.push(computeEffMetrics(Object.assign({}, rev, { source: 'Review' })));
    });
    filteredDecisions.forEach(function (d) {
      if (d.effectiveStatus !== 'Approved') return;
      var ratio = d.realizationPct / 100;
      var expF = d.selectedImpact.financialDeltaM;
      var actF = round2(expF >= 0 ? expF * ratio : expF * (2 - ratio));
      var expS = d.selectedImpact.scheduleDeltaMonths;
      var actS = round1(expS < 0 ? expS * ratio : expS * (2 - ratio));
      var expSt = d.selectedImpact.strategicDeltaPts;
      var actSt = round1(expSt >= 0 ? expSt * ratio : expSt * (2 - ratio));
      var opt = d.selectedOption || {};
      var cycleEn = (d.postExecutionDefault && d.postExecutionDefault.reviewCycle_en) || 'Post-Approval Tracking';
      var cycleAr = (d.postExecutionDefault && d.postExecutionDefault.reviewCycle_ar) || 'متابعة ما بعد الاعتماد';
      effItems.push(computeEffMetrics({
        id: d.id,
        decisionId: d.id,
        initiativeId: d.initiativeId,
        source: 'Approved',
        title_en: d.title_en,
        title_ar: d.title_ar,
        selectedOption_en: (opt.id || '') + ' · ' + (opt.label_en || ''),
        selectedOption_ar: (opt.id || '') + ' · ' + (opt.label_ar || ''),
        approvedDate: '2026-12-26',
        reviewDate: cycleEn,
        reviewDate_ar: cycleAr,
        expectedFinancialM: expF,
        actualFinancialM: actF,
        expectedScheduleMonths: expS,
        actualScheduleMonths: actS,
        expectedStrategicPts: expSt,
        actualStrategicPts: actSt,
        realizationPct: d.realizationPct,
        lessons_en: 'Live SteerCo approval linked at ' + d.realizationPct + '% actual realization against baseline plan.',
        lessons_ar: 'اعتماد فوري من اللجنة التوجيهية بنسبة تحقق فعلي ' + d.realizationPct + '% مقارنة بالخطة الأساسية.'
      }));
    });

    var totExpF = 0, totActF = 0, sumEff = 0, sumSchedVar = 0, sumStratVar = 0;
    effItems.forEach(function (it) {
      totExpF += it.expectedFinancialM;
      totActF += it.actualFinancialM;
      sumEff += it.effectivenessPct;
      sumSchedVar += it.scheduleVarianceMonths;
      sumStratVar += it.strategicVariancePts;
    });
    var decisionEffectiveness = {
      items: effItems,
      evaluatedCount: effItems.length,
      avgEffectivenessPct: effItems.length > 0 ? round1(sumEff / effItems.length) : 0,
      totalExpectedFinancialM: round2(totExpF),
      totalActualFinancialM: round2(totActF),
      totalFinancialVarianceM: round2(totActF - totExpF),
      avgScheduleVarianceMonths: effItems.length > 0 ? round1(sumSchedVar / effItems.length) : 0,
      avgStrategicVariancePts: effItems.length > 0 ? round1(sumStratVar / effItems.length) : 0
    };

    var pendingDecisionsCount = 0;
    var approvedDecisionsCount = 0;
    var totalDecisionDelayCostM = 0;
    filteredDecisions.forEach(function (d) {
      if (d.effectiveStatus === 'Approved') {
        approvedDecisionsCount += 1;
      } else {
        pendingDecisionsCount += 1;
        totalDecisionDelayCostM += d.simDelayImpactM;
      }
    });
    totalDecisionDelayCostM = round2(totalDecisionDelayCostM);

    var openActionsCount = 0;
    var overdueActionsCount = 0;
    var closedActionsCount = 0;
    filteredActions.forEach(function (ca) {
      if (ca.effectiveStatus === 'Closed') closedActionsCount += 1;
      else openActionsCount += 1;
      if (ca.effectiveStatus === 'Overdue') overdueActionsCount += 1;
    });
    var actionClosureRatePct = filteredActions.length > 0 ? round1((closedActionsCount / filteredActions.length) * 100) : 0;

    // Dynamic Answer-First executive headline
    var isSimActive = (extraDelayMonths > 0 && !!shockInitId) || budgetVariancePct !== 0 || adkarShockPts < 0;
    var addedRiskM = round2(simValueAtRisk - baseValueAtRisk);
    var headlineEn = isSimActive
      ? 'Stress Test Active: ' + cascadeCount + ' initiatives rippled (+' + addedRiskM + 'M SAR added value at risk); L4 Run-Rate drops to SAR ' + l4Total + 'M (' + runRateCoveragePct + '% of target) and Portfolio ROI shifts to ' + portfolioRoi + 'x.'
      : 'Portfolio Conclusion: SAR ' + l4Total + 'M (' + runRateCoveragePct + '%) of the SAR ' + targetTotal + 'M target is in active L4 run-rate, but only SAR ' + l5Total + 'M (' + realizationRatePct + '%) is L5 Finance-audited — unlocking SAR ' + pendingAuditGap + 'M pending audit & resolving ' + (ragCounts.Red || 0) + ' Red blockers is the top SteerCo priority.';

    var headlineAr = isSimActive
      ? 'محاكاة الضغط نشطة: تأثر ' + cascadeCount + ' مبادرات عبر سلسلة الاعتماديات (+' + addedRiskM + ' مليون ريال قيمة معرضة للخطر)؛ الأثر التشغيلي L4 ينخفض إلى ' + l4Total + ' مليون ريال (' + runRateCoveragePct + '%) وعائد المحفظة إلى ' + portfolioRoi + 'x.'
      : 'الخلاصة التنفيذية: ' + l4Total + ' مليون ريال (' + runRateCoveragePct + '%) من مستهدف ' + targetTotal + ' مليون ريال قيد التشغيل الفعلي (L4)، بينما المدقق مالياً (L5) لا يتجاوز ' + l5Total + ' مليون ريال (' + realizationRatePct + '%) — تسريع تدقيق ' + pendingAuditGap + ' مليون ريال وحسم ' + (ragCounts.Red || 0) + ' تعثرات حمراء هو قرار اللجنة الأهم اليوم.';

    return {
      isDag: cascade.isDag,
      isSimActive: isSimActive,
      initiatives: filtered,
      allInitiatives: allEnriched,
      dependents: cascade.dependents,
      pillars: pillarRollups,
      funnel: funnel,
      waterfall: waterfall,
      regions: simRegions,
      raid: filteredRaid,
      decisions: filteredDecisions,
      allDecisions: allEnrichedDecisions,
      decisionImpact: decisionImpact,
      decisionEffectiveness: decisionEffectiveness,
      correctiveActions: filteredActions,
      allCorrectiveActions: allEnrichedActions,
      headline_en: headlineEn,
      headline_ar: headlineAr,
      kpis: {
        count: filtered.length,
        targetTotalM: targetTotal,
        l3TotalM: l3Total,
        baseL4TotalM: baseL4Total,
        l4TotalM: l4Total,
        baseL5TotalM: baseL5Total,
        l5TotalM: l5Total,
        unapprovedGapM: unapprovedGap,
        executionLeakageM: executionLeakage,
        pendingAuditGapM: pendingAuditGap,
        realizationRatePct: realizationRatePct,
        runRateCoveragePct: runRateCoveragePct,
        baseBudgetTotalM: baseBudgetTotal,
        simBudgetTotalM: simBudgetTotal,
        spentTotalM: spentTotal,
        portfolioRoi: portfolioRoi,
        realizedRoi: realizedRoi,
        baseValueAtRiskM: baseValueAtRisk,
        simValueAtRiskM: simValueAtRisk,
        addedRiskM: addedRiskM,
        avgPortfolioAdkar: avgPortfolioAdkar,
        ragCounts: ragCounts,
        cascadeCount: cascadeCount,
        totalDecisionsCount: filteredDecisions.length,
        pendingDecisionsCount: pendingDecisionsCount,
        approvedDecisionsCount: approvedDecisionsCount,
        totalDecisionDelayCostM: totalDecisionDelayCostM,
        avgEffectivenessPct: decisionEffectiveness.avgEffectivenessPct,
        evaluatedDecisionsCount: decisionEffectiveness.evaluatedCount,
        decisionFinancialVarianceM: decisionEffectiveness.totalFinancialVarianceM,
        totalActionsCount: filteredActions.length,
        openActionsCount: openActionsCount,
        overdueActionsCount: overdueActionsCount,
        closedActionsCount: closedActionsCount,
        actionClosureRatePct: actionClosureRatePct
      }
    };
  }

  return {
    STAGE_ORDER: STAGE_ORDER,
    ADKAR_KEYS: ADKAR_KEYS,
    avgAdkar: avgAdkar,
    blockingAdkarStage: blockingAdkarStage,
    topologicalSort: topologicalSort,
    simulateCascade: simulateCascade,
    computePortfolio: computePortfolio
  };
}));
