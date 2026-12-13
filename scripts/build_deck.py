#!/usr/bin/env python3
"""Generates a 12-slide 16:9 McKinsey/BCG-style Executive SteerCo Deck from data/vro_portfolio.json."""
import html
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "data" / "vro_portfolio.json"
ENGINE_PATH = ROOT / "js" / "engine.js"
DECK_HTML = ROOT / "docs" / "deck.html"
DECK_PDF = ROOT / "docs" / "VRO_Executive_SteerCo_Deck.pdf"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def compute_models() -> dict:
    script = f"""
    const fs = require('fs');
    const engine = require({json.dumps(str(ENGINE_PATH))});
    const data = JSON.parse(fs.readFileSync({json.dumps(str(DATA_PATH))}, 'utf8'));
    const base = engine.computePortfolio(data, {{}}, {{}});
    const s1 = engine.computePortfolio(data, {{}}, {{shockInitId:'INIT-01', extraDelayMonths:4, budgetVariancePct:0, adkarShockPts:0}});
    const s2 = engine.computePortfolio(data, {{}}, {{shockInitId:'INIT-02', extraDelayMonths:3, budgetVariancePct:15, adkarShockPts:0}});
    const s3 = engine.computePortfolio(data, {{}}, {{shockInitId:'INIT-10', extraDelayMonths:2, budgetVariancePct:0, adkarShockPts:-20}});
    console.log(JSON.stringify({{base, s1, s2, s3}}));
    """
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
    return json.loads(res.stdout)


def e(x) -> str:
    return html.escape(str(x))


def svg_waterfall(base: dict) -> str:
    steps = base["waterfall"]
    labels = {
        "target": "Target Value",
        "unapproved": "Unapproved L1-L2",
        "l3": "L3 Committed",
        "leakage": "Execution Leakage",
        "l4": "L4 Run-Rate",
        "auditGap": "Pending L5 Audit",
        "l5": "L5 Audited",
    }
    max_v = 205.0
    w, h = 880, 310
    pl, pr, pt, pb = 48, 20, 32, 54
    cw, ch = w - pl - pr, h - pt - pb
    sw = cw / len(steps)
    bw = 68

    def yp(v):
        return pt + ch - (max(0.0, v) / max_v) * ch

    out = [f'<svg viewBox="0 0 {w} {h}" style="width:100%;height:auto;">']
    for g in range(5):
        gv = g * 50
        gy = yp(gv)
        out.append(f'<line x1="{pl}" y1="{gy:.1f}" x2="{w-pr}" y2="{gy:.1f}" stroke="#E2E8F0" stroke-dasharray="3,3"/>')
        out.append(f'<text x="{pl-8}" y="{gy+4:.1f}" text-anchor="end" font-size="11" fill="#64748B">{gv}</text>')

    for idx, st in enumerate(steps):
        cx = pl + idx * sw + sw / 2
        x = cx - bw / 2
        top = yp(max(st["start"], st["end"]))
        bot = yp(min(st["start"], st["end"]))
        bh = max(3, bot - top)
        col = "#0B2545"
        if st["type"] == "delta":
            col = "#B91C1C"
        elif st["type"] == "subtotal":
            col = "#1D4ED8"
        elif st["type"] == "final":
            col = "#0D6E5B"
        if idx > 0:
            prev = steps[idx - 1]
            py = yp(prev["start"] if prev["type"] == "delta" else prev["end"])
            px = pl + (idx - 1) * sw + sw / 2 + bw / 2
            out.append(f'<line x1="{px:.1f}" y1="{py:.1f}" x2="{x:.1f}" y2="{py:.1f}" stroke="#94A3B8" stroke-dasharray="3,2"/>')
        out.append(f'<rect x="{x:.1f}" y="{top:.1f}" width="{bw}" height="{bh:.1f}" rx="4" fill="{col}"/>')
        out.append(f'<text x="{cx:.1f}" y="{top-8:.1f}" text-anchor="middle" font-size="12.5" font-weight="700" fill="{col}">{st["value"]:.1f}M</text>')
        out.append(f'<text x="{cx:.1f}" y="{h-24}" text-anchor="middle" font-size="11" font-weight="600" fill="#1E293B">{e(labels[st["key"]])}</text>')
    out.append("</svg>")
    return "".join(out)


def svg_dag(inits: list) -> str:
    by_id = {i["id"]: i for i in inits}
    depth = {}

    def gdepth(iid):
        if iid in depth:
            return depth[iid]
        deps = by_id[iid].get("dependencies", [])
        d = 0 if not deps else max(gdepth(x) + 1 for x in deps)
        depth[iid] = d
        return d

    for i in inits:
        gdepth(i["id"])

    layers = {}
    max_l = max(depth.values())
    for i in inits:
        layers.setdefault(depth[i["id"]], []).append(i)

    w, h = 920, 315
    nw, nh = 172, 36
    cgap = (w - 40 - nw) / max(1, max_l)
    pos = {}
    for l in range(max_l + 1):
        arr = layers.get(l, [])
        x = 20 + l * cgap
        sh = (h - 14) / max(1, len(arr))
        for idx, it in enumerate(arr):
            y = 7 + idx * sh + (sh - nh) / 2
            pos[it["id"]] = (x, y)

    out = [f'<svg viewBox="0 0 {w} {h}" style="width:100%;max-height:105mm;height:auto;display:block;">']
    out.append('<defs><marker id="arr" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#64748B"/></marker></defs>')
    for it in inits:
        for dep in it.get("dependencies", []):
            x1, y1 = pos[dep][0] + nw, pos[dep][1] + nh / 2
            x2, y2 = pos[it["id"]][0] - 4, pos[it["id"]][1] + nh / 2
            cx1, cx2 = x1 + (x2 - x1) * 0.45, x2 - (x2 - x1) * 0.45
            out.append(f'<path d="M{x1:.1f},{y1:.1f} C{cx1:.1f},{y1:.1f} {cx2:.1f},{y2:.1f} {x2:.1f},{y2:.1f}" fill="none" stroke="#94A3B8" stroke-width="1.5" marker-end="url(#arr)"/>')

    for it in inits:
        x, y = pos[it["id"]]
        rag = it["rag"]
        stroke = "#0D6E5B" if rag == "Green" else ("#B45309" if rag == "Amber" else "#B91C1C")
        bg = "#FEF2F2" if rag == "Red" else ("#FFFBEB" if rag == "Amber" else "#FFFFFF")
        t = it["title_en"]
        if len(t) > 23:
            t = t[:21] + "…"
        out.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{nw}" height="{nh}" rx="6" fill="{bg}" stroke="{stroke}" stroke-width="1.7"/>')
        out.append(f'<text x="{x+8:.1f}" y="{y+14:.1f}" font-size="10" font-weight="700" fill="#0B2545">{it["id"]} · {it["stage"]} · {it["targetValueM"]:.1f}M</text>')
        out.append(f'<text x="{x+8:.1f}" y="{y+28:.1f}" font-size="9.5" fill="#334155">{e(t)}</text>')
    out.append("</svg>")
    return "".join(out)


def slide_wrap(num: int, kicker: str, title: str, body: str) -> str:
    return f"""
    <section class="slide">
      <div class="s-head">
        <div class="s-kicker">{e(kicker)}</div>
        <h2 class="s-title">{e(title)}</h2>
      </div>
      <div class="s-body">{body}</div>
      <div class="s-foot">
        <span>VRO &amp; Transformation Delivery Accelerator (Illustrative Synthetic Portfolio) · Abdulaziz Auqab Alharbi</span>
        <span class="num">Slide {num} / 12</span>
      </div>
    </section>
    """


def build_html(data: dict, models: dict) -> str:
    base = models["base"]
    s1, s2, s3 = models["s1"], models["s2"], models["s3"]
    k = base["kpis"]
    inits = base["allInitiatives"]
    pillars = base["pillars"]
    regions = base["regions"]
    top_raid = [r for r in base["raid"] if r["escalation"] == "SteerCo"][:5]

    css = """
    @page { size: 338.67mm 190.5mm; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; font-family: 'Inter', -apple-system, Arial, sans-serif; color: #0F172A; background: #FFFFFF; }
    .slide {
      width: 338.67mm; height: 190.5mm; padding: 13mm 16mm 10mm;
      position: relative; overflow: hidden; page-break-after: always;
      display: flex; flex-direction: column; justify-content: space-between;
      background: #FFFFFF;
    }
    .slide:last-child { page-break-after: auto; }
    .cover {
      background-color: #0B2545;
      background-image: linear-gradient(96deg, rgba(11, 37, 69, 0.94) 0%, rgba(11, 37, 69, 0.80) 56%, rgba(13, 110, 91, 0.56) 100%), url('../assets/hero-riyadh-vro.jpg');
      background-size: cover;
      background-position: center;
      color: #FFFFFF; justify-content: center; padding: 20mm 22mm;
    }
    .cover-tag { display: inline-block; padding: 4px 12px; border: 1px solid rgba(255,255,255,0.35); border-radius: 999px; font-size: 11pt; font-weight: 600; margin-bottom: 14px; color: #E2E8F0; }
    .cover h1 { font-size: 32pt; line-height: 1.15; margin: 0 0 12px; font-weight: 700; max-width: 85%; }
    .cover p { font-size: 14pt; color: #CBD5E1; max-width: 78%; line-height: 1.5; margin: 0 0 28px; }
    .cover-meta { display: flex; gap: 36px; border-top: 1px solid rgba(255,255,255,0.25); padding-top: 16px; font-size: 11pt; color: #E2E8F0; }
    .s-head { border-bottom: 2px solid #0B2545; padding-bottom: 6px; margin-bottom: 10px; }
    .s-kicker { font-size: 9pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #0D6E5B; margin-bottom: 3px; }
    .s-title { font-size: 17.5pt; font-weight: 700; color: #0B2545; margin: 0; line-height: 1.2; }
    .s-body { flex: 1; display: flex; flex-direction: column; justify-content: flex-start; gap: 10px; overflow: hidden; }
    .s-foot { border-top: 1px solid #E2E8F0; padding-top: 5px; display: flex; justify-content: space-between; font-size: 8.5pt; color: #64748B; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
    .grid-2 { display: grid; grid-template-columns: 1.25fr 1fr; gap: 14px; }
    .grid-2-eq { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .box { border: 1px solid #E2E8F0; border-radius: 8px; padding: 11px 13px; background: #F8FAFC; }
    .box-white { border: 1px solid #CBD5E1; border-radius: 8px; padding: 11px 13px; background: #FFFFFF; }
    .box-navy { border-top: 4px solid #0B2545; }
    .box-emerald { border-top: 4px solid #0D6E5B; }
    .box-crimson { border-top: 4px solid #B91C1C; }
    .box-amber { border-top: 4px solid #B45309; }
    .big-num { font-size: 22pt; font-weight: 700; color: #0B2545; margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 9pt; }
    th { background: #0B2545; color: #FFFFFF; text-align: left; padding: 6px 8px; font-weight: 600; }
    td { padding: 5.5px 8px; border-bottom: 1px solid #E2E8F0; vertical-align: top; }
    tr:nth-child(even) td { background: #F8FAFC; }
    .pill { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 8pt; font-weight: 700; }
    .p-red { background: #FEE2E2; color: #B91C1C; }
    .p-amb { background: #FEF3C7; color: #B45309; }
    .p-grn { background: #ECFDF5; color: #0D6E5B; }
    .p-nav { background: #EFF6FF; color: #0B2545; }
    ul.clean { margin: 4px 0 0; padding-left: 16px; display: grid; gap: 5px; font-size: 9.5pt; color: #334155; }
    .num { font-variant-numeric: tabular-nums; }
    """

    slides = []

    # Slide 1: Cover
    slides.append(f"""
    <section class="slide cover">
      <div>
        <div class="cover-tag">VISION 2030 VRO DELIVERY ACCELERATOR · EXECUTIVE STEERCO PACK</div>
        <h1>Closing the Strategy-to-Execution Gap in Saudi Public Entities</h1>
        <p>A stage-gated (L0–L5) value assurance framework, dependency cascade simulator, and 16-directorate ADKAR adoption tracker built on an illustrative SAR {k['targetTotalM']:.1f}M transformation portfolio.</p>
        <div class="cover-meta">
          <div><strong>Prepared by</strong><br>Abdulaziz Auqab Alharbi</div>
          <div><strong>Date</strong><br>December 2026</div>
          <div><strong>Portfolio Scope</strong><br>4 Pillars · 15 Initiatives · 16 Directorates</div>
          <div><strong>Portfolio Links</strong><br>abdulaziz-auqab.github.io/project</div>
        </div>
      </div>
    </section>
    """)

    # Slide 2: Executive Summary (SCQA)
    s2_body = f"""
    <div class="grid-4">
      <div class="box box-navy"><div style="font-size:9pt;color:#475569;font-weight:600;">Target Annual Value</div><div class="big-num num">SAR {k['targetTotalM']:.1f}M</div><div style="font-size:8.5pt;color:#64748B;">Across 4 MECE Pillars &amp; 15 Initiatives</div></div>
      <div class="box box-navy"><div style="font-size:9pt;color:#475569;font-weight:600;">L4 Active Run-Rate</div><div class="big-num num">SAR {k['l4TotalM']:.1f}M</div><div style="font-size:8.5pt;color:#64748B;">{k['runRateCoveragePct']}% of Target currently live</div></div>
      <div class="box box-emerald"><div style="font-size:9pt;color:#475569;font-weight:600;">L5 Finance-Audited</div><div class="big-num num" style="color:#0D6E5B;">SAR {k['l5TotalM']:.1f}M</div><div style="font-size:8.5pt;color:#64748B;">{k['realizationRatePct']}% verified realization</div></div>
      <div class="box box-crimson"><div style="font-size:9pt;color:#475569;font-weight:600;">Baseline Value at Risk</div><div class="big-num num" style="color:#B91C1C;">SAR {k['baseValueAtRiskM']:.1f}M</div><div style="font-size:8.5pt;color:#64748B;">{k['ragCounts'].get('Red',0)} Critical Red blockers</div></div>
    </div>
    <div class="grid-2-eq" style="margin-top:4px;">
      <div class="box-white">
        <h3 style="margin:0 0 6px;color:#0B2545;font-size:11pt;">SCQA Framing</h3>
        <ul class="clean">
          <li><strong>Situation:</strong> The entity committed SAR {k['l3TotalM']:.1f}M across 15 initiatives spanning digital delivery, procurement cost-out, 16-region workforce operations, and GRC.</li>
          <li><strong>Complication:</strong> Despite {k['runRateCoveragePct']}% active L4 run-rate, SAR {k['pendingAuditGapM']:.1f}M sits unaudited and 3 upstream bottlenecks threaten downstream KPIs.</li>
          <li><strong>Question:</strong> Which L0–L5 controls, bottleneck interventions, and regional ADKAR waves maximize verified FY2027 value?</li>
          <li><strong>Answer:</strong> Unblock INIT-02/07 ERP integration, enforce L5 audit cadence on L4 assets, and deploy change champions to 4 lagging regions.</li>
        </ul>
      </div>
      <div class="box-white">
        <h3 style="margin:0 0 6px;color:#0B2545;font-size:11pt;">3 Immediate SteerCo Priorities</h3>
        <ul class="clean">
          <li><strong>1. Fast-Track L5 Finance Sign-Off (SAR {k['pendingAuditGapM']:.1f}M):</strong> Complete verification on L4-ready assets (INIT-03, INIT-06, INIT-02) within 30 days.</li>
          <li><strong>2. Break Upstream Tech &amp; Compliance Bottlenecks:</strong> Assign dedicated ERP integration sprint to INIT-07 and issue digital-only routing circular for INIT-02.</li>
          <li><strong>3. Close Regional ADKAR Gap:</strong> Target Ability &amp; Reinforcement (&lt;55) in Northern Borders, Najran, Al Jawf, and Jazan.</li>
        </ul>
      </div>
    </div>
    """
    slides.append(slide_wrap(2, "Executive Summary · Answer-First", f"SAR {k['l4TotalM']:.1f}M is in active L4 run-rate, but unlocking SAR {k['pendingAuditGapM']:.1f}M pending audit requires clearing 3 bottlenecks", s2_body))

    # Slide 3: Execution Gap Diagnostic
    s3_body = f"""
    <div class="grid-3">
      <div class="box box-crimson">
        <h3 style="margin:0 0 6px;color:#B91C1C;font-size:11pt;">Gap 1: Unapproved Pipeline Haircut</h3>
        <div class="big-num num" style="color:#B91C1C;">SAR {k['unapprovedGapM']:.1f}M</div>
        <p style="font-size:9pt;color:#475569;margin:4px 0 0;">Initiatives stuck at L1–L2 (INIT-08 LCGPA, INIT-15 Facilities) or scoped down at L3 without locked business cases.</p>
      </div>
      <div class="box box-amber">
        <h3 style="margin:0 0 6px;color:#B45309;font-size:11pt;">Gap 2: Execution &amp; Delay Leakage</h3>
        <div class="big-num num" style="color:#B45309;">SAR {k['executionLeakageM']:.1f}M</div>
        <p style="font-size:9pt;color:#475569;margin:4px 0 0;">L3-committed initiatives stalled by ERP API dependency (INIT-07, 3m delay), PDPL clearance (INIT-04), and regional telemetry gaps (INIT-14).</p>
      </div>
      <div class="box box-navy">
        <h3 style="margin:0 0 6px;color:#0B2545;font-size:11pt;">Gap 3: Unaudited Run-Rate</h3>
        <div class="big-num num">SAR {k['pendingAuditGapM']:.1f}M</div>
        <p style="font-size:9pt;color:#475569;margin:4px 0 0;">Value operationalized in 5 L4 initiatives without formal Finance L5 sign-off, creating reporting credibility risk at SteerCo.</p>
      </div>
    </div>
    <div class="box-white" style="margin-top:4px;">
      <h3 style="margin:0 0 6px;color:#0B2545;font-size:10.5pt;">Root-Cause Comparison: Traditional PMO vs. Stage-Gated VRO Accelerator</h3>
      <table>
        <thead><tr><th>Dimension</th><th>Legacy Reporting PMO</th><th>VRO Stage-Gate Accelerator</th></tr></thead>
        <tbody>
          <tr><td><strong>Value Tracking</strong></td><td>Self-reported % completion (watermelons: green outside, red inside)</td><td>Finance-audited L0–L5 gates; zero value counted until P&amp;L verified at L5</td></tr>
          <tr><td><strong>Dependencies</strong></td><td>Static spreadsheet dates with blind spots</td><td>Directed Acyclic Graph (DAG) with automatic delay-cascade stress testing</td></tr>
          <tr><td><strong>Regional Rollout</strong></td><td>One-size-fits-all circulars from Riyadh HQ</td><td>16-directorate ADKAR matrix isolating exact blocking stage per region</td></tr>
        </tbody>
      </table>
    </div>
    """
    slides.append(slide_wrap(3, "Diagnostic · Root Causes", "Three structural leaks explain why SAR 128.5M of target value is not yet Finance-audited at L5", s3_body))

    # Slide 4: Target VRO Operating Model
    s4_body = """
    <div class="grid-4">
      <div class="box box-navy"><h3 style="margin:0 0 6px;font-size:10.5pt;color:#0B2545;">1. Executive SteerCo</h3><p style="font-size:8.8pt;color:#334155;">Bi-weekly 45-min decision forum. Approves L3 charters, resolves Red escalations, and enforces cross-department circulars.</p></div>
      <div class="box box-emerald"><h3 style="margin:0 0 6px;font-size:10.5pt;color:#0D6E5B;">2. VRO Delivery Hub</h3><p style="font-size:8.8pt;color:#334155;">Weekly gate-keeping, DAG bottleneck tracking, RAID management, and Flash Report synthesis with zero manual consolidation.</p></div>
      <div class="box box-navy"><h3 style="margin:0 0 6px;font-size:10.5pt;color:#0B2545;">3. Finance &amp; Audit Partner</h3><p style="font-size:8.8pt;color:#334155;">Independent baseline validation at L2 and rigorous hard-dollar / FTE reallocation audit before unlocking L5 status.</p></div>
      <div class="box box-amber"><h3 style="margin:0 0 6px;font-size:10.5pt;color:#B45309;">4. 16 Regional Focal Points</h3><p style="font-size:8.8pt;color:#334155;">Named change champions across all 16 Saudi directorates owning local ADKAR execution and weekly telemetry hygiene.</p></div>
    </div>
    <div class="box-white" style="margin-top:6px;">
      <h3 style="margin:0 0 6px;color:#0B2545;font-size:10.5pt;">Weekly Governance Drumbeat</h3>
      <table>
        <thead><tr><th>Cadence</th><th>Forum</th><th>Key Inputs</th><th>Mandatory Output / Decision</th></tr></thead>
        <tbody>
          <tr><td><strong>Monday</strong></td><td>Regional Telemetry Sync</td><td>16-directorate ADKAR &amp; operational feeds</td><td>Flag regional blocking stage (&lt;60) and data anomalies</td></tr>
          <tr><td><strong>Wednesday</strong></td><td>VRO Working Review</td><td>Initiative milestones, RAID updates, DAG shifts</td><td>Update RAG status; trigger cascade stress test if delay &gt;1m</td></tr>
          <tr><td><strong>Thursday</strong></td><td>SteerCo Flash Distribution</td><td>1-page automated Flash Report (max 3 asks)</td><td>Written pre-read distributed 48h before Executive SteerCo</td></tr>
          <tr><td><strong>Monthly</strong></td><td>Finance L5 Value Audit</td><td>L4 run-rate logs vs. GL / payroll baselines</td><td>Promote verified savings to L5 or open leakage remediation</td></tr>
        </tbody>
      </table>
    </div>
    """
    slides.append(slide_wrap(4, "Target Operating Model", "A four-tier governance cadence links Riyadh SteerCo decisions directly to 16 regional focal points", s4_body))

    # Slide 5: L0-L5 Stage-Gate Framework
    gate_rows = []
    funnel_map = {b["stage"]: b for b in base["funnel"]}
    for g in data["stageGates"]:
        fb = funnel_map.get(g["code"], {"count": 0, "targetM": 0})
        gate_rows.append(f"<tr><td><span class='pill p-nav'>{g['code']}</span></td><td><strong>{e(g['name_en'])}</strong></td><td>{e(g['signOff_en'])}</td><td>{e(g['criteria_en'])}</td><td class='num'><strong>{fb['count']}</strong></td><td class='num'><strong>SAR {fb['targetM']:.1f}M</strong></td></tr>")
    s5_body = f"""
    <table>
      <thead><tr><th>Gate</th><th>Stage Name</th><th>Sign-Off Authority</th><th>Mandatory Exit Criteria</th><th>Init #</th><th>Target Value</th></tr></thead>
      <tbody>{''.join(gate_rows)}</tbody>
    </table>
    <div class="box" style="margin-top:8px;">
      <strong>Non-Negotiable Rule:</strong> No initiative may claim L5 realized value without Finance &amp; Internal Audit sign-off against baseline budgets. Currently <strong>4 initiatives (SAR {k['l5TotalM']:.1f}M)</strong> hold L5 certification and <strong>5 initiatives (SAR {k['l4TotalM'] - k['l5TotalM']:.1f}M net delta)</strong> sit in L4 awaiting audit closure.
    </div>
    """
    slides.append(slide_wrap(5, "Governance Framework · L0–L5", "Strict L0–L5 exit gates prevent premature benefit claims and concentrate 69% of portfolio value in L4–L5", s5_body))

    # Slide 6: MECE Value Driver Tree
    p_cols = []
    for p in pillars:
        items_li = "".join(
            f"<div style='padding:5px 7px;background:#fff;border:1px solid #E2E8F0;border-radius:5px;margin-top:5px;'>"
            f"<div style='display:flex;justify-content:space-between;font-size:8pt;font-weight:700;color:#475569;'><span>{i['id']} · {i['stage']}</span><span>{i['targetValueM']:.1f}M</span></div>"
            f"<div style='font-size:8.5pt;font-weight:600;color:#0F172A;'>{e(i['title_en'])}</div></div>"
            for i in p["initiatives"]
        )
        p_cols.append(f"""
        <div class="box box-navy">
          <div style="display:flex;justify-content:space-between;align-items:baseline;">
            <strong style="font-size:9.5pt;color:#0B2545;">{p['id']} · {e(p['name_en'])}</strong>
          </div>
          <div class="num" style="font-size:14pt;font-weight:700;color:#0D6E5B;margin:3px 0;">SAR {p['targetM']:.1f}M <span style="font-size:8.5pt;color:#64748B;">(Bud {p['simBudgetM']:.1f}M)</span></div>
          {items_li}
        </div>
        """)
    s6_body = f'<div class="grid-4">{"".join(p_cols)}</div>'
    slides.append(slide_wrap(6, "Value Architecture · MECE", f"Four MECE pillars account for SAR {k['targetTotalM']:.1f}M in annualized target impact on SAR {k['baseBudgetTotalM']:.1f}M budget (2.99x ROI)", s6_body))

    # Slide 7: Value Waterfall Bridge
    s7_body = f"""
    <div class="box-white">{svg_waterfall(base)}</div>
    <div class="grid-3">
      <div class="box"><strong>L3 Commitment Conversion (90.6%)</strong><br><span style="font-size:8.8pt;color:#475569;">Only SAR {k['unapprovedGapM']:.1f}M sits outside locked L3 plans, led by INIT-08 (LCGPA) and INIT-15 (Facilities).</span></div>
      <div class="box"><strong>Execution Leakage (SAR {k['executionLeakageM']:.1f}M)</strong><br><span style="font-size:8.8pt;color:#475569;">Driven by 4 L3 initiatives not yet at L4 run-rate (INIT-04, INIT-07, INIT-12, INIT-14).</span></div>
      <div class="box"><strong>Fastest Quick-Win (SAR {k['pendingAuditGapM']:.1f}M)</strong><br><span style="font-size:8.8pt;color:#475569;">Closing Finance L5 audits on L4 assets yields immediate verified impact without new capex.</span></div>
    </div>
    """
    slides.append(slide_wrap(7, "Value Bridge · Waterfall", f"Value realization narrows from SAR {k['targetTotalM']:.1f}M target to SAR {k['l5TotalM']:.1f}M audited across three distinct leakage points", s7_body))

    # Slide 8: Critical-Path DAG
    s8_body = f"""
    <div class="box-white">{svg_dag(inits)}</div>
    <div class="grid-2-eq">
      <div class="box box-crimson"><strong>Critical Chain A (4 Hops): INIT-01 → INIT-02 → INIT-10 → INIT-14</strong><br><span style="font-size:8.8pt;color:#334155;">Any workflow slippage in INIT-02 directly stalls field dispatch (INIT-10) and blinds the Executive KPI Telemetry Hub (INIT-14).</span></div>
      <div class="box box-amber"><strong>Critical Chain B (3 Hops): INIT-05 → INIT-06 → INIT-15 &amp; INIT-02 → INIT-07</strong><br><span style="font-size:8.8pt;color:#334155;">Procurement automation (INIT-07) and facility consolidation (INIT-15) cannot scale until upstream catalog and routing feeds stabilize.</span></div>
    </div>
    """
    slides.append(slide_wrap(8, "Dependency Architecture · DAG", "Two multi-hop critical paths concentrate systemic execution risk on INIT-02 and INIT-10", s8_body))

    # Slide 9: Stress-Test Sensitivity Analysis
    scenarios = [
        ("Baseline (Current Plan)", base),
        ("Scenario 1: Core Licensing +4m Delay (INIT-01)", s1),
        ("Scenario 2: ERP Crunch (+3m INIT-02, +15% Budget)", s2),
        ("Scenario 3: Regional ADKAR Resistance (-20 pts, +2m INIT-10)", s3),
    ]
    scen_rows = []
    for name, m in scenarios:
        mk = m["kpis"]
        scen_rows.append(
            f"<tr><td><strong>{e(name)}</strong></td>"
            f"<td class='num'>{mk['cascadeCount']}</td>"
            f"<td class='num'>SAR {mk['l4TotalM']:.1f}M</td>"
            f"<td class='num'>SAR {mk['l5TotalM']:.1f}M</td>"
            f"<td class='num' style='color:#B91C1C;font-weight:700;'>SAR {mk['simValueAtRiskM']:.1f}M</td>"
            f"<td class='num'>SAR {mk['simBudgetTotalM']:.1f}M</td>"
            f"<td class='num'><strong>{mk['portfolioRoi']:.2f}x</strong></td></tr>"
        )
    s9_body = f"""
    <table>
      <thead><tr><th>Stress-Test Scenario</th><th>Rippled Init #</th><th>L4 Run-Rate</th><th>L5 Audited</th><th>Value at Risk</th><th>Total Budget</th><th>Target ROI</th></tr></thead>
      <tbody>{''.join(scen_rows)}</tbody>
    </table>
    <div class="grid-2-eq" style="margin-top:6px;">
      <div class="box box-crimson"><strong>Why Upstream Delays Hurt Most</strong><br><span style="font-size:9pt;color:#334155;">A single +4 month slip on root initiative INIT-01 ripples to <strong>{s1['kpis']['cascadeCount']} downstream initiatives</strong>, expanding Value at Risk from SAR {k['baseValueAtRiskM']:.1f}M to <strong>SAR {s1['kpis']['simValueAtRiskM']:.1f}M</strong> and cutting L4 run-rate by SAR {k['l4TotalM'] - s1['kpis']['l4TotalM']:.1f}M.</span></div>
      <div class="box box-amber"><strong>Adoption Resistance Erodes Multi-Region ROI</strong><br><span style="font-size:9pt;color:#334155;">A -20 point ADKAR drop across the 16 directorates (Scenario 3) cuts active L4 run-rate to <strong>SAR {s3['kpis']['l4TotalM']:.1f}M</strong> even without major IT slippage — proving change management is a hard financial lever.</span></div>
    </div>
    """
    slides.append(slide_wrap(9, "Stress-Test Sensitivity · BFS Cascade", "Stress testing reveals a 4-month upstream delay triples Value at Risk via 9-node DAG contagion", s9_body))

    # Slide 10: High-Severity RAID & Top 3 SteerCo Decisions
    raid_rows = []
    for r in top_raid:
        sev = r["likelihood"] * r["impact"]
        raid_rows.append(f"<tr><td><strong>{r['id']}</strong></td><td>{r['type']}</td><td>{r['initiativeId']}</td><td><strong>{e(r['title_en'])}</strong></td><td class='num'><span class='pill p-red'>{r['likelihood']}×{r['impact']}={sev}</span></td><td>{e(r['mitigation_en'])}</td></tr>")
    s10_body = f"""
    <table>
      <thead><tr><th>ID</th><th>Type</th><th>Init</th><th>SteerCo-Escalated Risk / Issue</th><th>Severity</th><th>Actionable Mitigation</th></tr></thead>
      <tbody>{''.join(raid_rows)}</tbody>
    </table>
    <div class="grid-3" style="margin-top:4px;">
      <div class="box box-navy"><strong>Decision 1 (INIT-07):</strong> Mandate dedicated ERP vendor sprint to unblock three-way match API before Dec 28.</div>
      <div class="box box-navy"><strong>Decision 2 (INIT-02):</strong> Sign executive circular retiring parallel paper archiving across the last 3 regional directorates.</div>
      <div class="box box-navy"><strong>Decision 3 (INIT-04):</strong> Approve non-classified sandbox pilot to satisfy SDAIA/PDPL review without halting rollout.</div>
    </div>
    """
    slides.append(slide_wrap(10, "RAID Escalations · SteerCo Asks", "Five severity 16–25 items require executive intervention; resolving top 3 unlocks SAR 28.0M in stalled L3–L4 value", s10_body))

    # Slide 11: 16-Region ADKAR Matrix
    reg_rows_l = []
    reg_rows_r = []
    for idx, reg in enumerate(regions):
        blk = f"{reg['blockingStage']} ({reg['blockingScore']})"
        cls = "p-red" if reg["blockingScore"] < 55 else ("p-amb" if reg["blockingScore"] < 70 else "p-grn")
        row = f"<tr><td><strong>{e(reg['name_en'])}</strong></td><td class='num'>{reg['A']}</td><td class='num'>{reg['D']}</td><td class='num'>{reg['K']}</td><td class='num'>{reg['Ab']}</td><td class='num'>{reg['R']}</td><td class='num'><strong>{reg['avgScore']}</strong></td><td><span class='pill {cls}'>{blk}</span></td></tr>"
        if idx < 8:
            reg_rows_l.append(row)
        else:
            reg_rows_r.append(row)
    s11_body = f"""
    <div class="grid-2-eq">
      <table><thead><tr><th>Directorate</th><th>A</th><th>D</th><th>K</th><th>Ab</th><th>R</th><th>Avg</th><th>Blocker</th></tr></thead><tbody>{''.join(reg_rows_l)}</tbody></table>
      <table><thead><tr><th>Directorate</th><th>A</th><th>D</th><th>K</th><th>Ab</th><th>R</th><th>Avg</th><th>Blocker</th></tr></thead><tbody>{''.join(reg_rows_r)}</tbody></table>
    </div>
    <div style="display:grid;grid-template-columns:2.4fr 1fr;gap:12px;align-items:stretch;">
      <div class="box"><strong>Key Insight:</strong> Across all 16 Saudi directorates, <strong>Awareness (72–94)</strong> and <strong>Desire (62–91)</strong> are high, but <strong>Ability &amp; Reinforcement</strong> drop below 55 in Jazan, Najran, Al Baha, Al Jawf, and Northern Borders — calling for hands-on coaching rather than more awareness emails.</div>
      <div style="border-radius:8px;overflow:hidden;border:1px solid #CBD5E1;height:25mm;position:relative;">
        <img src="../assets/saudi-regions-visual.jpg" alt="16 Saudi Regions Conceptual Visual" style="width:100%;height:100%;object-fit:cover;display:block;">
        <span style="position:absolute;bottom:3px;right:5px;font-size:6.5pt;color:#E2E8F0;background:rgba(11,37,69,0.75);padding:1px 5px;border-radius:4px;">Conceptual Visual</span>
      </div>
    </div>
    """
    slides.append(slide_wrap(11, "Change Management · 16 Directorates", "ADKAR diagnostics pinpoint Ability & Reinforcement (<55) in 5 border/southern regions as the adoption bottleneck", s11_body))

    # Slide 12: 90-Day Roadmap
    s12_body = """
    <div class="grid-3">
      <div class="box box-emerald">
        <div class="pill p-grn" style="margin-bottom:6px;">DAYS 1–30 · STABILIZE &amp; CERTIFY</div>
        <h3 style="margin:0 0 8px;color:#0B2545;font-size:11pt;">Lock Quick-Win L5 Audits &amp; Unblock ERP</h3>
        <ul class="clean">
          <li>Close Finance L5 audits on INIT-03 (Self-Service) and INIT-02 (Workflow) to book +SAR 27.5M verified impact.</li>
          <li>Issue binding executive circular retiring paper logbooks in final 3 directorates.</li>
          <li>Launch dedicated 3-week ERP API sprint for INIT-07 P2P automation.</li>
        </ul>
      </div>
      <div class="box box-navy">
        <div class="pill p-nav" style="margin-bottom:6px;">DAYS 31–60 · SCALE &amp; REINFORCE</div>
        <h3 style="margin:0 0 8px;color:#0B2545;font-size:11pt;">Deploy 16-Region ADKAR Wave &amp; KPI Hub</h3>
        <ul class="clean">
          <li>Deploy targeted hands-on Ability coaching in 5 lagging directorates (score &lt;55).</li>
          <li>Connect live field telemetry from INIT-10 into Executive KPI Hub (INIT-14).</li>
          <li>Enforce ERP PO block on maverick spend &gt; SAR 25k under INIT-06.</li>
        </ul>
      </div>
      <div class="box box-amber">
        <div class="pill p-amb" style="margin-bottom:6px;">DAYS 61–90 · INSTITUTIONALIZE</div>
        <h3 style="margin:0 0 8px;color:#0B2545;font-size:11pt;">Promote L3 Pipeline &amp; Lock FY2027 Run-Rate</h3>
        <ul class="clean">
          <li>Graduate INIT-04 (GenAI Copilot), INIT-07, and INIT-14 through L4 operational gate.</li>
          <li>Present L3 business cases for INIT-08 (LCGPA) and INIT-15 (Facilities).</li>
          <li>Hand over automated SteerCo Flash Report cadence to permanent VRO team.</li>
        </ul>
      </div>
    </div>
    <div class="box-white" style="margin-top:6px;display:flex;justify-content:space-between;align-items:center;">
      <div><strong>90-Day Target Outcome:</strong> Lift L5 Finance-Audited value from <strong>SAR 58.0M (31.1%)</strong> to <strong>SAR 115M+ (62%+)</strong> while eliminating all Red SteerCo blockers.</div>
      <div style="font-size:9pt;color:#0D6E5B;font-weight:700;">abdulaziz.au.alharbi@gmail.com</div>
    </div>
    """
    slides.append(slide_wrap(12, "Implementation Roadmap · 90 Days", "A phased 90-day plan targets doubling L5 audited value to SAR 115M+ while closing regional adoption gaps", s12_body))

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>VRO Executive SteerCo Deck - Abdulaziz Alharbi</title>
<style>{css}</style>
</head>
<body>
{''.join(slides)}
</body>
</html>"""


def main() -> None:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    models = compute_models()
    DECK_HTML.parent.mkdir(parents=True, exist_ok=True)
    DECK_HTML.write_text(build_html(data, models), encoding="utf-8")
    subprocess.run(
        [
            CHROME,
            "--headless=new",
            "--disable-gpu",
            "--no-pdf-header-footer",
            f"--print-to-pdf={DECK_PDF}",
            f"file://{DECK_HTML}",
        ],
        check=True,
        capture_output=True,
    )
    print(f"Generated {DECK_HTML.relative_to(ROOT)} and {DECK_PDF.relative_to(ROOT)} ({DECK_PDF.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
