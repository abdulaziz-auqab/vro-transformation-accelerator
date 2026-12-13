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


def svg_harvey(pct: int, size: int = 15, color: str = "#0B2545") -> str:
    r = size / 2 - 1.5
    cx = cy = size / 2
    inner = f'<circle cx="{cx}" cy="{cy}" r="{r:.1f}" fill="#FFFFFF" stroke="{color}" stroke-width="1.4"/>'
    if pct >= 100:
        inner = f'<circle cx="{cx}" cy="{cy}" r="{r:.1f}" fill="{color}" stroke="{color}" stroke-width="1.4"/>'
    elif pct == 75:
        inner += f'<path d="M{cx},{cy} L{cx},{cy-r} A{r},{r} 0 1,1 {cx-r},{cy} Z" fill="{color}"/>'
    elif pct == 50:
        inner += f'<path d="M{cx},{cy} L{cx},{cy-r} A{r},{r} 0 0,1 {cx},{cy+r} Z" fill="{color}"/>'
    elif pct == 25:
        inner += f'<path d="M{cx},{cy} L{cx},{cy-r} A{r},{r} 0 0,1 {cx+r},{cy} Z" fill="{color}"/>'
    return f'<svg width="{size}" height="{size}" viewBox="0 0 {size} {size}" style="vertical-align:middle;display:inline-block;">{inner}</svg>'


def svg_waterfall_mini(base: dict) -> str:
    steps = base["waterfall"]
    labels = {
        "target": "Target",
        "unapproved": "Unappr.",
        "l3": "L3 Plan",
        "leakage": "Leakage",
        "l4": "L4 Run",
        "auditGap": "Pending",
        "l5": "L5 Audit",
    }
    max_v = 210.0
    w, h = 380, 175
    pl, pr, pt, pb = 14, 12, 22, 28
    cw, ch = w - pl - pr, h - pt - pb
    sw = cw / len(steps)
    bw = 32

    def yp(v):
        return pt + ch - (max(0.0, v) / max_v) * ch

    out = [f'<svg viewBox="0 0 {w} {h}" style="width:100%;height:auto;display:block;">']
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
            out.append(f'<line x1="{px:.1f}" y1="{py:.1f}" x2="{x:.1f}" y2="{py:.1f}" stroke="#CBD5E1" stroke-dasharray="2,2"/>')
        out.append(f'<rect x="{x:.1f}" y="{top:.1f}" width="{bw}" height="{bh:.1f}" rx="3" fill="{col}"/>')
        out.append(f'<text x="{cx:.1f}" y="{top-5:.1f}" text-anchor="middle" font-size="8.5" font-weight="700" fill="{col}">{st["value"]:.0f}M</text>')
        out.append(f'<text x="{cx:.1f}" y="{h-10}" text-anchor="middle" font-size="8" font-weight="600" fill="#475569">{e(labels[st["key"]])}</text>')
    out.append("</svg>")
    return "".join(out)


def svg_sankey(base: dict) -> str:
    k = base["kpis"]
    pillars = base["pillars"]
    w, h = 940, 235
    lx, mx, rx = 185, 465, 755
    nw = 18
    p_flows = []
    for p in pillars:
        l5 = sum(i["l5AuditedM"] for i in p["initiatives"])
        l4p = sum(max(0.0, i["l4RunRateM"] - i["l5AuditedM"]) for i in p["initiatives"])
        leak = max(0.0, p["targetM"] - l5 - l4p)
        p_flows.append({"id": p["id"], "name": p["name_en"], "total": p["targetM"], "l5": l5, "l4p": l4p, "leak": leak})

    total_m = max(1.0, k["targetTotalM"])
    usable_h = h - 42
    scale = (usable_h - 36) / total_m

    mid_nodes = [
        {"key": "l5", "label": "L5 Finance-Audited", "val": k["l5TotalM"], "col": "#0D6E5B"},
        {"key": "l4p", "label": "L4 Active (Audit Backlog)", "val": k["pendingAuditGapM"], "col": "#1D4ED8"},
        {"key": "leak", "label": "Unapproved & Slippage", "val": round(total_m - k["l5TotalM"] - k["pendingAuditGapM"], 1), "col": "#B91C1C"},
    ]
    out_nodes = [
        {"key": "locked", "label": f"Locked Value ({k['realizationRatePct']}%)", "val": k["l5TotalM"], "col": "#0D6E5B"},
        {"key": "recov", "label": f"Recoverable Pool ({100 - float(k['realizationRatePct']):.0f}%)", "val": round(total_m - k["l5TotalM"], 1), "col": "#B45309"},
    ]

    p_pos = {}
    cy = 18.0
    p_cols = ["#0D6E5B", "#1D4ED8", "#0B2545", "#B45309"]
    for idx, pf in enumerate(p_flows):
        bh = max(14.0, pf["total"] * scale)
        p_pos[pf["id"]] = {"y": cy, "h": bh, "cur": cy, "col": p_cols[idx % 4], "pf": pf}
        cy += bh + 12.0

    m_pos = {}
    cy = 18.0
    for mn in mid_nodes:
        bh = max(16.0, mn["val"] * scale)
        m_pos[mn["key"]] = {"y": cy, "h": bh, "inCur": cy, "outCur": cy, "col": mn["col"], "mn": mn}
        cy += bh + 15.0

    o_pos = {}
    cy = 24.0
    for on in out_nodes:
        bh = max(20.0, on["val"] * scale)
        o_pos[on["key"]] = {"y": cy, "h": bh, "cur": cy, "col": on["col"], "on": on}
        cy += bh + 20.0

    def ribbon(x0, y0, h0, x1, y1, h1, col, op=0.28):
        mx1, mx2 = x0 + (x1 - x0) * 0.45, x1 - (x1 - x0) * 0.45
        d = f"M{x0:.1f},{y0:.1f} C{mx1:.1f},{y0:.1f} {mx2:.1f},{y1:.1f} {x1:.1f},{y1:.1f} L{x1:.1f},{y1+h1:.1f} C{mx2:.1f},{y1+h1:.1f} {mx1:.1f},{y0+h0:.1f} {x0:.1f},{y0+h0:.1f} Z"
        return f'<path d="{d}" fill="{col}" fill-opacity="{op}"/>'

    out = [f'<svg viewBox="0 0 {w} {h}" style="width:100%;height:auto;display:block;">']
    for pf in p_flows:
        sp = p_pos[pf["id"]]
        for mkey, val in [("l5", pf["l5"]), ("l4p", pf["l4p"]), ("leak", pf["leak"])]:
            if val <= 0.1:
                continue
            mp = m_pos[mkey]
            rh = max(2.5, val * scale)
            out.append(ribbon(lx + nw, sp["cur"], rh, mx, mp["inCur"], rh, mp["col"], 0.28))
            sp["cur"] += rh
            mp["inCur"] += rh

    for mkey, okey in [("l5", "locked"), ("l4p", "recov"), ("leak", "recov")]:
        mp, op = m_pos[mkey], o_pos[okey]
        rh = mp["h"]
        out.append(ribbon(mx + nw, mp["outCur"], rh, rx, op["cur"], rh, mp["col"], 0.28))
        mp["outCur"] += rh
        op["cur"] += rh

    for pf in p_flows:
        sp = p_pos[pf["id"]]
        short_name = pf["name"][:24] + ("…" if len(pf["name"]) > 24 else "")
        out.append(f'<rect x="{lx}" y="{sp["y"]:.1f}" width="{nw}" height="{sp["h"]:.1f}" rx="4" fill="{sp["col"]}"/>')
        out.append(f'<text x="{lx-8}" y="{sp["y"]+sp["h"]/2-2:.1f}" text-anchor="end" font-size="9.5" font-weight="700" fill="#0F172A">{pf["id"]} · {e(short_name)}</text>')
        out.append(f'<text x="{lx-8}" y="{sp["y"]+sp["h"]/2+10:.1f}" text-anchor="end" font-size="8.5" fill="#475569">SAR {pf["total"]:.1f}M</text>')

    for mn in mid_nodes:
        mp = m_pos[mn["key"]]
        my = mp["y"] + mp["h"] / 2
        out.append(f'<rect x="{mx}" y="{mp["y"]:.1f}" width="{nw}" height="{mp["h"]:.1f}" rx="4" fill="{mp["col"]}"/>')
        out.append(f'<rect x="{mx+nw/2-74:.1f}" y="{my-15:.1f}" width="148" height="30" rx="6" fill="#FFFFFF" fill-opacity="0.95" stroke="#CBD5E1"/>')
        out.append(f'<text x="{mx+nw/2}" y="{my-2:.1f}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0B2545">{e(mn["label"])}</text>')
        out.append(f'<text x="{mx+nw/2}" y="{my+10:.1f}" text-anchor="middle" font-size="9" font-weight="700" fill="{mp["col"]}">SAR {mn["val"]:.1f}M</text>')

    for on in out_nodes:
        op = o_pos[on["key"]]
        out.append(f'<rect x="{rx}" y="{op["y"]:.1f}" width="{nw}" height="{op["h"]:.1f}" rx="4" fill="{op["col"]}"/>')
        out.append(f'<text x="{rx+nw+8}" y="{op["y"]+op["h"]/2-2:.1f}" text-anchor="start" font-size="10" font-weight="700" fill="#0F172A">{e(on["label"])}</text>')
        out.append(f'<text x="{rx+nw+8}" y="{op["y"]+op["h"]/2+10:.1f}" text-anchor="start" font-size="9.5" font-weight="700" fill="{op["col"]}">SAR {on["val"]:.1f}M</text>')

    out.append("</svg>")
    return "".join(out)


def svg_chevrons() -> str:
    w, h = 920, 48
    waves = [
        ("WAVE 1 · DAYS 1–30", "Stabilize & Certify Quick Wins", "#0D6E5B"),
        ("WAVE 2 · DAYS 31–60", "Recover Leakage & Scale ADKAR", "#1D4ED8"),
        ("WAVE 3 · DAYS 61–90", "Institutionalize FY2027 Cadence", "#0B2545"),
    ]
    cw = 296
    gap = 12
    out = [f'<svg viewBox="0 0 {w} {h}" style="width:100%;height:auto;display:block;margin-bottom:4px;">']
    for idx, (tag, sub, col) in enumerate(waves):
        x = idx * (cw + gap)
        tip = 16
        pts = (
            f"{x},0 {x+cw},0 {x+cw+tip},{h/2} {x+cw},{h} {x},{h}"
            if idx == 0 else
            f"{x},0 {x+cw},0 {x+cw+tip},{h/2} {x+cw},{h} {x},{h} {x+tip},{h/2}"
        )
        out.append(f'<polygon points="{pts}" fill="{col}"/>')
        tx = x + (22 if idx == 0 else 32)
        out.append(f'<text x="{tx}" y="19" font-size="10" font-weight="700" fill="#FFFFFF">{e(tag)}</text>')
        out.append(f'<text x="{tx}" y="35" font-size="9.5" fill="#E2E8F0">{e(sub)}</text>')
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
      background-color: #061326;
      background-image: linear-gradient(96deg, rgba(6, 19, 38, 0.94) 0%, rgba(6, 19, 38, 0.74) 54%, rgba(6, 19, 38, 0.24) 100%), url('../assets/earth-orbital-capture.jpg');
      background-size: cover;
      background-position: center;
      color: #FFFFFF; justify-content: space-between; padding: 18mm 22mm 14mm;
    }
    .cover-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
    .cover-kpi { background: rgba(11, 37, 69, 0.72); border: 1px solid rgba(255, 255, 255, 0.22); border-radius: 8px; padding: 8px 12px; }
    .cover-kpi small { display: block; font-size: 7.5pt; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.05em; }
    .cover-kpi strong { font-size: 14pt; color: #FFFFFF; }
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
      <div style="margin-top:8mm;">
        <div class="cover-tag">VISION 2030 VRO DELIVERY ACCELERATOR · EXECUTIVE STEERCO PACK</div>
        <h1>Closing the Strategy-to-Execution Gap in Saudi Public Entities</h1>
        <p>A stage-gated (L0–L5) value assurance framework, dependency cascade simulator, and 16-directorate ADKAR adoption tracker built on an illustrative SAR {k['targetTotalM']:.1f}M transformation portfolio.</p>
      </div>
      <div>
        <div class="cover-kpis">
          <div class="cover-kpi"><small>Target Annual Value</small><strong class="num">SAR {k['targetTotalM']:.1f}M</strong></div>
          <div class="cover-kpi"><small>L4 Active Run-Rate</small><strong class="num">SAR {k['l4TotalM']:.1f}M ({k['runRateCoveragePct']}%)</strong></div>
          <div class="cover-kpi"><small>L5 Finance-Audited</small><strong class="num" style="color:#34D399;">SAR {k['l5TotalM']:.1f}M ({k['realizationRatePct']}%)</strong></div>
          <div class="cover-kpi"><small>Portfolio Target ROI</small><strong class="num">{k['portfolioRoi']:.2f}x</strong></div>
        </div>
        <div class="cover-meta">
          <div><strong>Prepared by</strong><br>Abdulaziz Auqab Alharbi</div>
          <div><strong>Profile</strong><br>Business Administration Graduate · KSA Ops &amp; PMO</div>
          <div><strong>Scope</strong><br>4 Pillars · 15 Initiatives · 16 Directorates</div>
          <div><strong>Visual</strong><br>Conceptual Visual · WebGL2 Orbital Relief (NASA Blue Marble)</div>
        </div>
      </div>
    </section>
    """)

    # Slide 2: Executive Tear Sheet (SCQA + Mini Waterfall + Priorities)
    s2_body = f"""
    <div class="grid-4">
      <div class="box box-navy"><div style="font-size:8.5pt;color:#475569;font-weight:600;">Target Annual Value</div><div class="big-num num">SAR {k['targetTotalM']:.1f}M</div><div style="font-size:8pt;color:#64748B;">Across 4 MECE Pillars &amp; 15 Initiatives</div></div>
      <div class="box box-navy"><div style="font-size:8.5pt;color:#475569;font-weight:600;">L4 Active Run-Rate</div><div class="big-num num">SAR {k['l4TotalM']:.1f}M</div><div style="font-size:8pt;color:#64748B;">{k['runRateCoveragePct']}% of Target currently live</div></div>
      <div class="box box-emerald"><div style="font-size:8.5pt;color:#475569;font-weight:600;">L5 Finance-Audited</div><div class="big-num num" style="color:#0D6E5B;">SAR {k['l5TotalM']:.1f}M</div><div style="font-size:8pt;color:#64748B;">{k['realizationRatePct']}% verified realization</div></div>
      <div class="box box-crimson"><div style="font-size:8.5pt;color:#475569;font-weight:600;">Baseline Value at Risk</div><div class="big-num num" style="color:#B91C1C;">SAR {k['baseValueAtRiskM']:.1f}M</div><div style="font-size:8pt;color:#64748B;">{k['ragCounts'].get('Red',0)} Critical Red blockers</div></div>
    </div>
    <div style="display:grid;grid-template-columns:1.1fr 1.05fr 1fr;gap:11px;margin-top:2px;flex:1;">
      <div class="box-white">
        <h3 style="margin:0 0 6px;color:#0B2545;font-size:10.5pt;">SCQA Framing</h3>
        <ul class="clean" style="font-size:8.8pt;">
          <li><strong>Situation:</strong> Entity committed SAR {k['l3TotalM']:.1f}M across 15 initiatives spanning digital, procurement, workforce, and GRC.</li>
          <li><strong>Complication:</strong> Despite {k['runRateCoveragePct']}% active L4 run-rate, SAR {k['pendingAuditGapM']:.1f}M sits unaudited and 3 Red bottlenecks threaten downstream KPIs.</li>
          <li><strong>Question:</strong> Which L0–L5 controls and regional ADKAR waves maximize verified FY2027 value?</li>
          <li><strong>Answer:</strong> Unblock INIT-02/07 ERP links, close L4→L5 audits, and deploy coaching to 4 lagging regions.</li>
        </ul>
      </div>
      <div class="box-white" style="display:flex;flex-direction:column;justify-content:space-between;">
        <h3 style="margin:0 0 4px;color:#0B2545;font-size:10.5pt;">Executive Tear Sheet · Value Bridge (SAR M)</h3>
        {svg_waterfall_mini(base)}
        <div style="font-size:8pt;color:#475569;border-top:1px solid #E2E8F0;padding-top:5px;">Only <strong>{k['realizationRatePct']}%</strong> is P&amp;L-certified today; <strong>SAR {k['pendingAuditGapM']:.1f}M</strong> sits one audit away in L4.</div>
      </div>
      <div class="box-white">
        <h3 style="margin:0 0 6px;color:#0B2545;font-size:10.5pt;">Top 3 SteerCo Decisions Today</h3>
        <ul class="clean" style="font-size:8.8pt;">
          <li><strong>1. Fast-Track L5 Audit (SAR {k['pendingAuditGapM']:.1f}M):</strong> Certify L4-ready assets (INIT-03, INIT-06, INIT-02) within 30 days.</li>
          <li><strong>2. Break Tech Bottlenecks:</strong> Mandate dedicated ERP sprint for INIT-07 and paper-retirement circular for INIT-02.</li>
          <li><strong>3. Close Regional ADKAR Gap:</strong> Deploy hands-on Ability coaching (&lt;55) to Northern Borders, Najran, Al Jawf, and Jazan.</li>
        </ul>
      </div>
    </div>
    """
    slides.append(slide_wrap(2, "Executive Tear Sheet · Answer-First", f"SAR {k['l4TotalM']:.1f}M is in active L4 run-rate, but unlocking SAR {k['pendingAuditGapM']:.1f}M pending audit requires clearing 3 bottlenecks", s2_body))

    # Slide 3: End-to-End Portfolio Value Flow Sankey & Leakage Diagnostic
    s3_body = f"""
    <div class="box-white" style="padding:8px 12px;">
      <div style="font-size:9.5pt;font-weight:700;color:#0B2545;margin-bottom:2px;">End-to-End Portfolio Value Flow Sankey (4 MECE Pillars → Stage Gates → P&amp;L Outcomes)</div>
      {svg_sankey(base)}
    </div>
    <div class="grid-3">
      <div class="box box-crimson" style="padding:8px 11px;">
        <h3 style="margin:0 0 3px;color:#B91C1C;font-size:10pt;">Leak 1: Unapproved L1–L2 (SAR {k['unapprovedGapM']:.1f}M)</h3>
        <p style="font-size:8.5pt;color:#475569;margin:0;">Initiatives stuck pre-charter (INIT-08 LCGPA, INIT-15 Facilities) without locked finance baselines.</p>
      </div>
      <div class="box box-amber" style="padding:8px 11px;">
        <h3 style="margin:0 0 3px;color:#B45309;font-size:10pt;">Leak 2: Execution Slippage (SAR {k['executionLeakageM']:.1f}M)</h3>
        <p style="font-size:8.5pt;color:#475569;margin:0;">L3-committed assets stalled by ERP API dependency (INIT-07), PDPL clearance (INIT-04), &amp; telemetry gaps.</p>
      </div>
      <div class="box box-navy" style="padding:8px 11px;">
        <h3 style="margin:0 0 3px;color:#0B2545;font-size:10pt;">Leak 3: Unaudited L4 Backlog (SAR {k['pendingAuditGapM']:.1f}M)</h3>
        <p style="font-size:8.5pt;color:#475569;margin:0;">Value operationalized in 5 L4 initiatives awaiting Finance L5 sign-off for SteerCo credibility.</p>
      </div>
    </div>
    """
    slides.append(slide_wrap(3, "Value Flow Diagnostic · Sankey", f"Sankey attribution reveals why SAR {k['targetTotalM'] - k['l5TotalM']:.1f}M (69%) sits in recoverable pools across three leakage buckets", s3_body))

    # Slide 4: Target VRO Operating Model & Governance Maturity (Harvey Balls)
    s4_body = f"""
    <div class="grid-2">
      <div style="display:flex;flex-direction:column;gap:8px;">
        <div class="grid-2-eq" style="gap:8px;">
          <div class="box box-navy" style="padding:8px 10px;"><h3 style="margin:0 0 3px;font-size:9.5pt;color:#0B2545;">1. Executive SteerCo</h3><p style="font-size:8.2pt;color:#334155;margin:0;">Bi-weekly 45-min forum approving L3 charters and resolving Red escalations.</p></div>
          <div class="box box-emerald" style="padding:8px 10px;"><h3 style="margin:0 0 3px;font-size:9.5pt;color:#0D6E5B;">2. VRO Delivery Hub</h3><p style="font-size:8.2pt;color:#334155;margin:0;">Weekly gate-keeping, DAG tracking, RAID control, and automated Flash synthesis.</p></div>
          <div class="box box-navy" style="padding:8px 10px;"><h3 style="margin:0 0 3px;font-size:9.5pt;color:#0B2545;">3. Finance Audit Partner</h3><p style="font-size:8.2pt;color:#334155;margin:0;">Independent L2 baseline validation and P&amp;L audit before L5 sign-off.</p></div>
          <div class="box box-amber" style="padding:8px 10px;"><h3 style="margin:0 0 3px;font-size:9.5pt;color:#B45309;">4. 16 Focal Points</h3><p style="font-size:8.2pt;color:#334155;margin:0;">Named regional champions owning ADKAR execution and weekly telemetry hygiene.</p></div>
        </div>
        <div class="box-white" style="padding:8px 10px;">
          <h3 style="margin:0 0 5px;color:#0B2545;font-size:9.5pt;">Weekly Governance Drumbeat</h3>
          <table style="font-size:8.2pt;">
            <thead><tr><th>Cadence</th><th>Forum</th><th>Mandatory Output</th></tr></thead>
            <tbody>
              <tr><td><strong>Mon</strong></td><td>Regional Telemetry Sync</td><td>Isolate regional ADKAR blocking stage (&lt;60)</td></tr>
              <tr><td><strong>Wed</strong></td><td>VRO Working Review</td><td>Update RAG &amp; rerun DAG cascade stress test</td></tr>
              <tr><td><strong>Thu</strong></td><td>SteerCo Flash Pre-Read</td><td>1-page Brief distributed 48h prior (max 3 asks)</td></tr>
              <tr><td><strong>Monthly</strong></td><td>Finance L5 Value Audit</td><td>Promote verified L4 run-rate to L5 against GL</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      <div class="box-white" style="display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <h3 style="margin:0 0 8px;color:#0B2545;font-size:10.5pt;">Operating Model Maturity Scorecard (Harvey Balls)</h3>
          <table style="font-size:8.6pt;">
            <thead><tr><th>Governance Capability</th><th style="text-align:center;">Legacy PMO</th><th style="text-align:center;">VRO Target</th><th>Primary Audit Proof</th></tr></thead>
            <tbody>
              <tr><td><strong>Benefit Verification (L0–L5)</strong></td><td style="text-align:center;">{svg_harvey(25, 16, '#B91C1C')}</td><td style="text-align:center;">{svg_harvey(100, 16, '#0D6E5B')}</td><td>Finance GL / payroll reconciliation</td></tr>
              <tr><td><strong>Dependency Risk (BFS DAG)</strong></td><td style="text-align:center;">{svg_harvey(25, 16, '#B45309')}</td><td style="text-align:center;">{svg_harvey(100, 16, '#0D6E5B')}</td><td>Automated ripple &amp; VaR stress test</td></tr>
              <tr><td><strong>16-Region Change Adoption</strong></td><td style="text-align:center;">{svg_harvey(50, 16, '#B45309')}</td><td style="text-align:center;">{svg_harvey(75, 16, '#0B2545')}</td><td>Weekly 5-stage ADKAR telemetry</td></tr>
              <tr><td><strong>Procurement LCGPA &amp; P2P</strong></td><td style="text-align:center;">{svg_harvey(25, 16, '#B91C1C')}</td><td style="text-align:center;">{svg_harvey(75, 16, '#0B2545')}</td><td>ERP 3-way match &amp; contract compliance</td></tr>
              <tr><td><strong>SteerCo Decision Velocity</strong></td><td style="text-align:center;">{svg_harvey(50, 16, '#B45309')}</td><td style="text-align:center;">{svg_harvey(100, 16, '#0D6E5B')}</td><td>Top-3 Escalation SLA (&lt;14 days)</td></tr>
            </tbody>
          </table>
        </div>
        <div class="box" style="padding:8px 10px;font-size:8.2pt;color:#334155;">
          <strong>Harvey Legend:</strong> {svg_harvey(100, 13, '#0D6E5B')} Fully Institutionalized &nbsp;·&nbsp; {svg_harvey(75, 13, '#0B2545')} Scaling Wave &nbsp;·&nbsp; {svg_harvey(50, 13, '#B45309')} Partial / Siloed &nbsp;·&nbsp; {svg_harvey(25, 13, '#B91C1C')} Ad-Hoc / Gap
        </div>
      </div>
    </div>
    """
    slides.append(slide_wrap(4, "Target Operating Model · Maturity Matrix", "A four-tier governance cadence with Finance gate-keeping lifts VRO maturity from ad-hoc reporting to P&L assurance", s4_body))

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

    # Slide 11: 16-Region Orbital Footprint & ADKAR Matrix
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
    top3 = sorted(regions, key=lambda r: r["avgScore"], reverse=True)[:3]
    bot3 = sorted(regions, key=lambda r: r["avgScore"])[:3]
    leaders_txt = " · ".join(f"{e(r['name_en'])} (<strong>{r['avgScore']}</strong>)" for r in top3)
    hotspots_txt = " · ".join(f"{e(r['name_en'])} (<strong>{r['avgScore']}</strong>)" for r in bot3)
    s11_body = f"""
    <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:12px;align-items:stretch;">
      <div style="display:grid;grid-template-columns:1fr;gap:8px;">
        <table style="font-size:8.2pt;"><thead><tr><th>Directorate (Top Half)</th><th>A</th><th>D</th><th>K</th><th>Ab</th><th>R</th><th>Avg</th><th>Blocker</th></tr></thead><tbody>{''.join(reg_rows_l)}</tbody></table>
        <table style="font-size:8.2pt;"><thead><tr><th>Directorate (Bottom Half)</th><th>A</th><th>D</th><th>K</th><th>Ab</th><th>R</th><th>Avg</th><th>Blocker</th></tr></thead><tbody>{''.join(reg_rows_r)}</tbody></table>
      </div>
      <div class="box-white" style="display:flex;flex-direction:column;justify-content:space-between;padding:10px 12px;">
        <div style="position:relative;border-radius:8px;overflow:hidden;border:1px solid #CBD5E1;height:54mm;background:#061326;">
          <img src="../assets/earth-orbital-capture.jpg" alt="KSA 16-Directorate Sunlit 3D Orbital Footprint" style="width:100%;height:100%;object-fit:cover;display:block;">
          <span style="position:absolute;bottom:5px;right:7px;font-size:7pt;color:#E2E8F0;background:rgba(6,19,38,0.82);padding:2px 7px;border-radius:4px;">Conceptual Visual · Sunlit Orbital Relief</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
          <div class="box box-emerald" style="padding:7px 9px;font-size:8.2pt;">
            <strong style="color:#0D6E5B;">Adoption Leaders (&ge;82)</strong><br>
            {leaders_txt}
          </div>
          <div class="box box-crimson" style="padding:7px 9px;font-size:8.2pt;">
            <strong style="color:#B91C1C;">Hotspot Interventions (&lt;60)</strong><br>
            {hotspots_txt}
          </div>
        </div>
        <div class="box" style="padding:7px 9px;font-size:8.2pt;margin-top:6px;">
          <strong>Targeted Playbook:</strong> Awareness (72–94) is high nationwide, so deploy hands-on Ability coaching rather than circular emails.
        </div>
      </div>
    </div>
    """
    slides.append(slide_wrap(11, "16-Directorate Footprint · ADKAR", "ADKAR diagnostics pinpoint Ability & Reinforcement (<55) in border/southern regions against Riyadh HQ benchmarks", s11_body))

    # Slide 12: 90-Day Chevron Roadmap
    s12_body = f"""
    {svg_chevrons()}
    <div class="grid-3">
      <div class="box box-emerald">
        <div class="pill p-grn" style="margin-bottom:5px;">DAYS 1–30 · STABILIZE &amp; CERTIFY</div>
        <h3 style="margin:0 0 6px;color:#0B2545;font-size:10.5pt;">Lock Quick-Win L5 Audits &amp; Unblock ERP</h3>
        <ul class="clean" style="font-size:8.8pt;">
          <li>Close Finance L5 audits on INIT-03 (Self-Service) and INIT-02 (Workflow) to book +SAR 27.5M verified impact.</li>
          <li>Issue binding executive circular retiring paper logbooks in final 3 directorates.</li>
          <li>Launch dedicated 3-week ERP API sprint for INIT-07 P2P automation.</li>
        </ul>
      </div>
      <div class="box box-navy">
        <div class="pill p-nav" style="margin-bottom:5px;">DAYS 31–60 · RECOVER &amp; SCALE</div>
        <h3 style="margin:0 0 6px;color:#0B2545;font-size:10.5pt;">Deploy 16-Region ADKAR Wave &amp; KPI Hub</h3>
        <ul class="clean" style="font-size:8.8pt;">
          <li>Deploy targeted hands-on Ability coaching in lagging directorates (Northern Borders 54.4, Najran 57.2).</li>
          <li>Connect live field telemetry from INIT-10 into Executive KPI Hub (INIT-14).</li>
          <li>Enforce ERP PO block on maverick spend &gt; SAR 25k under INIT-06.</li>
        </ul>
      </div>
      <div class="box box-amber">
        <div class="pill p-amb" style="margin-bottom:5px;">DAYS 61–90 · INSTITUTIONALIZE</div>
        <h3 style="margin:0 0 6px;color:#0B2545;font-size:10.5pt;">Promote L3 Pipeline &amp; Lock FY2027 Run-Rate</h3>
        <ul class="clean" style="font-size:8.8pt;">
          <li>Graduate INIT-04 (GenAI Copilot), INIT-07, and INIT-14 through L4 operational gate.</li>
          <li>Present L3 business cases for INIT-08 (LCGPA) and INIT-15 (Facilities).</li>
          <li>Hand over automated SteerCo Flash Report cadence to permanent VRO team.</li>
        </ul>
      </div>
    </div>
    <div class="box-white" style="margin-top:4px;display:flex;justify-content:space-between;align-items:center;">
      <div style="font-size:9.2pt;"><strong>90-Day Target Outcome:</strong> Lift L5 Finance-Audited value from <strong>SAR 58.0M (31.1%)</strong> to <strong>SAR 115M+ (62%+)</strong> while eliminating all Red SteerCo blockers.</div>
      <div style="font-size:9pt;color:#0D6E5B;font-weight:700;">abdulaziz.au.alharbi@gmail.com</div>
    </div>
    """
    slides.append(slide_wrap(12, "Implementation Roadmap · 90 Days", "A three-wave chevron roadmap targets doubling L5 audited value to SAR 115M+ while closing regional adoption gaps", s12_body))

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
