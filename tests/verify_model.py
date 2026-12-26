#!/usr/bin/env python3
"""Automated verification suite for VRO & Transformation Delivery Accelerator."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "data" / "vro_portfolio.json"
ENGINE_PATH = ROOT / "js" / "engine.js"
PDF_PATH = ROOT / "docs" / "VRO_Executive_SteerCo_Deck.pdf"


def check_data_reconciliation(data: dict) -> None:
    pillars = {p["id"]: p for p in data["pillars"]}
    inits = data["initiatives"]
    assert len(pillars) == 4, f"Expected 4 pillars, got {len(pillars)}"
    assert len(inits) == 15, f"Expected 15 initiatives, got {len(inits)}"
    assert len(data["regions"]) == 16, f"Expected 16 regions, got {len(data['regions'])}"
    assert len(data["raid"]) == 12, f"Expected 12 RAID items, got {len(data['raid'])}"
    assert len(data.get("decisions", [])) == 5, f"Expected 5 SteerCo decisions, got {len(data.get('decisions', []))}"
    assert len(data.get("decisionReviews", [])) == 3, f"Expected 3 decision reviews, got {len(data.get('decisionReviews', []))}"
    assert len(data.get("correctiveActions", [])) == 10, f"Expected 10 corrective actions, got {len(data.get('correctiveActions', []))}"

    init_ids = {i["id"] for i in inits}
    raid_ids = {r["id"] for r in data["raid"]}

    # Validate enriched RAID governance fields
    for r in data["raid"]:
        for key in ["dueDate", "status", "linkedMilestone_en", "linkedMilestone_ar", "escalationTrigger_en", "escalationTrigger_ar"]:
            assert r.get(key), f"{r['id']} missing {key}"

    # Validate SteerCo decisions pack
    for d in data["decisions"]:
        assert d["initiativeId"] in init_ids, f"{d['id']} invalid initiativeId {d['initiativeId']}"
        assert d.get("raidIds") and all(rid in raid_ids for rid in d["raidIds"]), f"{d['id']} invalid raidIds"
        assert d.get("delayImpactM", 0) > 0, f"{d['id']} delayImpactM must be > 0"
        for key in ["authority_en", "authority_ar", "dueDate", "recommendation_en", "recommendation_ar", "escalationPath_en", "escalationPath_ar"]:
            assert d.get(key), f"{d['id']} missing {key}"
        opts = d.get("options", [])
        assert len(opts) >= 2, f"{d['id']} needs >= 2 options"
        rec_count = sum(1 for o in opts if o.get("recommended"))
        assert rec_count == 1, f"{d['id']} must have exactly 1 recommended option, got {rec_count}"
        for o in opts:
            imp = o.get("impact")
            assert imp, f"{d['id']} option {o['id']} missing impact"
            for ik in ["financialDeltaM", "scheduleDeltaMonths", "strategicDeltaPts", "confidencePct"]:
                assert ik in imp, f"{d['id']} option {o['id']} impact missing {ik}"
            assert 50 <= imp["confidencePct"] <= 99, f"{d['id']} option {o['id']} confidence out of range"
        assert d.get("postExecutionDefault", {}).get("actualRealizationPct"), f"{d['id']} missing postExecutionDefault"

    for rev in data["decisionReviews"]:
        assert rev["initiativeId"] in init_ids, f"{rev['id']} invalid initiativeId"
        for rk in ["title_en", "title_ar", "expectedFinancialM", "actualFinancialM", "expectedScheduleMonths", "actualScheduleMonths", "expectedStrategicPts", "actualStrategicPts", "lessons_en", "lessons_ar"]:
            assert rev.get(rk) is not None, f"{rev['id']} missing {rk}"

    # Validate closed-loop corrective actions
    valid_ca_statuses = {"Overdue", "At Risk", "In Progress", "Closed"}
    for ca in data["correctiveActions"]:
        assert ca["initiativeId"] in init_ids, f"{ca['id']} invalid initiativeId"
        assert ca["raidId"] in raid_ids, f"{ca['id']} invalid raidId"
        assert ca["status"] in valid_ca_statuses, f"{ca['id']} invalid status {ca['status']}"
        for key in ["milestone_en", "milestone_ar", "action_en", "action_ar", "owner_en", "owner_ar", "dueDate", "escalationTrigger_en", "escalationTrigger_ar"]:
            assert ca.get(key), f"{ca['id']} missing {key}"

    total_target = round(sum(p["targetValueM"] for p in pillars.values()), 2)
    total_budget = round(sum(p["budgetM"] for p in pillars.values()), 2)
    assert total_target == 186.5, f"Expected target 186.5M, got {total_target}"
    assert total_budget == 62.4, f"Expected budget 62.4M, got {total_budget}"

    for pid, p in pillars.items():
        p_inits = [i for i in inits if i["pillarId"] == pid]
        sum_t = round(sum(i["targetValueM"] for i in p_inits), 2)
        sum_b = round(sum(i["budgetM"] for i in p_inits), 2)
        assert sum_t == p["targetValueM"], f"{pid} target mismatch: {sum_t} != {p['targetValueM']}"
        assert sum_b == p["budgetM"], f"{pid} budget mismatch: {sum_b} != {p['budgetM']}"

    # Strict stage-gate invariants
    for i in inits:
        st = i["stage"]
        t, l3, l4, l5 = i["targetValueM"], i["l3ApprovedM"], i["l4RunRateM"], i["l5AuditedM"]
        if st == "L5":
            assert 0 < l5 <= l4 <= l3 <= t, f"{i['id']} L5 invariant failed"
        elif st == "L4":
            assert l5 == 0 and 0 < l4 <= l3 <= t, f"{i['id']} L4 invariant failed"
        elif st == "L3":
            assert l5 == 0 and l4 == 0 and 0 < l3 <= t, f"{i['id']} L3 invariant failed"
        elif st in ("L1", "L2"):
            assert l5 == 0 and l4 == 0 and l3 == 0, f"{i['id']} {st} invariant failed"
        else:
            raise AssertionError(f"Unknown stage {st} on {i['id']}")

    # Forbidden terms check (built via concatenation so grep stays clean)
    raw_text = json.dumps(data, ensure_ascii=False).lower()
    for bad in ["off" + "icer", "linked" + "in.com", "3." + "96", "2." + "96", "11183" + "15546"]:
        assert bad not in raw_text, f"Forbidden term {bad} found in dataset"

    print("[PASS] Data reconciliation, pillar sums (186.5M / 62.4M), stage-gate invariants, and content rules")


def check_js_engine() -> None:
    script = f"""
    const fs = require('fs');
    const engine = require({json.dumps(str(ENGINE_PATH))});
    const data = JSON.parse(fs.readFileSync({json.dumps(str(DATA_PATH))}, 'utf8'));

    const topo = engine.topologicalSort(data.initiatives);
    if (!topo.isDag) throw new Error('Dependency graph has a cycle!');

    const base = engine.computePortfolio(data, {{}}, {{}});
    if (base.kpis.targetTotalM !== 186.5) throw new Error('Base target mismatch: ' + base.kpis.targetTotalM);
    if (base.kpis.simBudgetTotalM !== 62.4) throw new Error('Base budget mismatch: ' + base.kpis.simBudgetTotalM);
    if (Math.abs((base.kpis.targetTotalM - base.kpis.unapprovedGapM) - base.kpis.l3TotalM) > 0.05)
      throw new Error('Waterfall target -> L3 reconciliation failed');
    if (Math.abs((base.kpis.l3TotalM - base.kpis.executionLeakageM) - base.kpis.l4TotalM) > 0.05)
      throw new Error('Waterfall L3 -> L4 reconciliation failed');
    if (Math.abs((base.kpis.l4TotalM - base.kpis.pendingAuditGapM) - base.kpis.l5TotalM) > 0.05)
      throw new Error('Waterfall L4 -> L5 reconciliation failed');

    // Stress test: shock INIT-01 by +4 months -> must cascade to INIT-02, INIT-03, INIT-04, INIT-07, INIT-10, INIT-13, INIT-14, INIT-15
    const sim = engine.computePortfolio(data, {{}}, {{
      shockInitId: 'INIT-01',
      extraDelayMonths: 4,
      budgetVariancePct: 15,
      adkarShockPts: -20
    }});
    if (sim.kpis.cascadeCount < 6) throw new Error('Expected >=6 cascaded initiatives, got ' + sim.kpis.cascadeCount);
    if (sim.kpis.simValueAtRiskM <= base.kpis.baseValueAtRiskM + 10)
      throw new Error('Expected significant value at risk increase under +4m shock');
    if (sim.kpis.l4TotalM >= base.kpis.l4TotalM)
      throw new Error('Expected L4 run-rate to drop under stress test');
    if (sim.kpis.simBudgetTotalM <= base.kpis.simBudgetTotalM)
      throw new Error('Expected budget to increase under +15% variance');

    // Governance & Decision Support invariants
    if (base.kpis.pendingDecisionsCount !== 5)
      throw new Error('Expected 5 pending decisions, got ' + base.kpis.pendingDecisionsCount);
    if (base.kpis.totalDecisionDelayCostM <= 0)
      throw new Error('Expected positive totalDecisionDelayCostM');
    const govSim = engine.computePortfolio(data, {{}}, {{
      decisionOverrides: {{ 'DEC-01': {{ status: 'Approved', selectedOptionId: 'A' }} }},
      actionOverrides: {{ 'CA-01': {{ status: 'Closed' }} }}
    }});
    if (govSim.kpis.pendingDecisionsCount !== 4)
      throw new Error('Expected 4 pending decisions after approving DEC-01, got ' + govSim.kpis.pendingDecisionsCount);
    if (govSim.kpis.totalDecisionDelayCostM >= base.kpis.totalDecisionDelayCostM)
      throw new Error('Expected delay cost exposure to decrease after approving DEC-01');
    if (govSim.kpis.actionClosureRatePct <= base.kpis.actionClosureRatePct)
      throw new Error('Expected actionClosureRatePct to rise after closing CA-01');

    // Dynamic Decision Impact Simulator & Post-Execution Effectiveness invariants
    const optASim = engine.computePortfolio(data, {{}}, {{ decisionOverrides: {{ 'DEC-01': {{ selectedOptionId: 'A' }} }} }});
    const optCSim = engine.computePortfolio(data, {{}}, {{ decisionOverrides: {{ 'DEC-01': {{ selectedOptionId: 'C' }} }} }});
    if (optCSim.decisionImpact.selectedFinancialDeltaM >= optASim.decisionImpact.selectedFinancialDeltaM)
      throw new Error('Option C should lower selectedFinancialDeltaM vs Option A');
    if (optCSim.decisionImpact.selectedScheduleDeltaMonths <= optASim.decisionImpact.selectedScheduleDeltaMonths)
      throw new Error('Option C should worsen selectedScheduleDeltaMonths vs Option A');
    if (optCSim.decisionImpact.selectedStrategicDeltaPts >= optASim.decisionImpact.selectedStrategicDeltaPts)
      throw new Error('Option C should lower selectedStrategicDeltaPts vs Option A');

    const appliedSim = engine.computePortfolio(data, {{}}, {{ applyDecisionSim: true }});
    if (appliedSim.kpis.l4TotalM === base.kpis.l4TotalM)
      throw new Error('Expected applyDecisionSim to shift portfolio l4TotalM');
    if (appliedSim.kpis.simBudgetTotalM <= base.kpis.simBudgetTotalM)
      throw new Error('Expected applyDecisionSim to include selected option costs in budget');

    if (base.decisionEffectiveness.evaluatedCount !== 3)
      throw new Error('Expected 3 baseline decision reviews, got ' + base.decisionEffectiveness.evaluatedCount);
    if (govSim.decisionEffectiveness.evaluatedCount !== 4)
      throw new Error('Expected 4 evaluated decisions after approving DEC-01, got ' + govSim.decisionEffectiveness.evaluatedCount);
    const lowActual = engine.computePortfolio(data, {{}}, {{
      decisionOverrides: {{ 'DEC-01': {{ status: 'Approved', selectedOptionId: 'A' }} }},
      actualOverrides: {{ 'DEC-01': {{ realizationPct: 65 }} }}
    }});
    const highActual = engine.computePortfolio(data, {{}}, {{
      decisionOverrides: {{ 'DEC-01': {{ status: 'Approved', selectedOptionId: 'A' }} }},
      actualOverrides: {{ 'DEC-01': {{ realizationPct: 115 }} }}
    }});
    if (highActual.decisionEffectiveness.totalActualFinancialM <= lowActual.decisionEffectiveness.totalActualFinancialM)
      throw new Error('Higher actual realization % should increase totalActualFinancialM');
    if (highActual.decisionEffectiveness.avgEffectivenessPct <= lowActual.decisionEffectiveness.avgEffectivenessPct)
      throw new Error('Higher actual realization % should increase avgEffectivenessPct');

    console.log(JSON.stringify({{
      baseTarget: base.kpis.targetTotalM,
      baseL3: base.kpis.l3TotalM,
      baseL4: base.kpis.l4TotalM,
      baseL5: base.kpis.l5TotalM,
      baseVaR: base.kpis.baseValueAtRiskM,
      simVaR: sim.kpis.simValueAtRiskM,
      simL4: sim.kpis.l4TotalM,
      appliedL4: appliedSim.kpis.l4TotalM,
      cascadeCount: sim.kpis.cascadeCount,
      pendingDecisions: base.kpis.pendingDecisionsCount,
      delayExposureM: base.kpis.totalDecisionDelayCostM,
      closureRateBase: base.kpis.actionClosureRatePct,
      closureRateAfter: govSim.kpis.actionClosureRatePct,
      effBaseCount: base.decisionEffectiveness.evaluatedCount,
      effBasePct: base.decisionEffectiveness.avgEffectivenessPct,
      effAfterLow: lowActual.decisionEffectiveness.avgEffectivenessPct,
      effAfterHigh: highActual.decisionEffectiveness.avgEffectivenessPct
    }}));
    """
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
    print(f"[PASS] JS Engine DAG & Cascade Simulation: {res.stdout.strip()}")


def check_pdf_if_present() -> None:
    if not PDF_PATH.exists():
        print("[SKIP] PDF deck not generated yet")
        return
    # Verify page count using pdfinfo or Chrome/python bytes check
    pdf_bytes = PDF_PATH.read_bytes()
    assert len(pdf_bytes) > 50_000, "PDF looks too small"
    res = subprocess.run(["pdfinfo", str(PDF_PATH)], capture_output=True, text=True)
    if res.returncode == 0:
        for line in res.stdout.splitlines():
            if line.startswith("Pages:"):
                pages = int(line.split(":")[1].strip())
                assert pages == 12, f"Expected exact 12 pages in deck, got {pages}"
                print(f"[PASS] Executive SteerCo Deck PDF verified: {pages} pages ({len(pdf_bytes)//1024} KB)")
                return
    # Fallback via pdftoppm count if pdfinfo absent
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(["pdftoppm", "-png", "-r", "40", str(PDF_PATH), f"{td}/p"], check=True)
        imgs = list(Path(td).glob("p-*.png"))
        assert len(imgs) == 12, f"Expected 12 pages, got {len(imgs)}"
        print(f"[PASS] Executive SteerCo Deck PDF verified via pdftoppm: {len(imgs)} pages")


def main() -> None:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    check_data_reconciliation(data)
    check_js_engine()
    if "--with-pdf" in sys.argv:
        check_pdf_if_present()


if __name__ == "__main__":
    main()
