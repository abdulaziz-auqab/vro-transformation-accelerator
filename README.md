# VRO & Transformation Delivery Accelerator
### مسرّع مكتب تحقيق الرؤية وإدارة التحول (Vision 2030 VRO Benchmark)

![VRO & Transformation Delivery Accelerator Social Banner](assets/banners/github-social-preview-1280x640.png)

> **Answer-First Summary:** Built on an illustrative **SAR 186.5M** Saudi public-sector transformation portfolio (**4 MECE pillars, 15 initiatives, 16 regional directorates**), this accelerator reconciles **SAR 121.7M (65.3%)** in active L4 run-rate down to **SAR 58.0M (31.1%)** Finance-audited L5 value — pinpointing **SAR 63.7M** pending audit sign-off and demonstrating via a live **DAG cascade simulator** how a single 4-month upstream delay ripples across **9 initiatives** and expands Value at Risk to **SAR 64.5M**.

* **Live Interactive Web App:** [abdulaziz-auqab.github.io/vro-transformation-accelerator](https://abdulaziz-auqab.github.io/vro-transformation-accelerator/)
* **Executive SteerCo Deck (12 Slides, 16:9 PDF):** [View / Download PDF Deck](https://abdulaziz-auqab.github.io/vro-transformation-accelerator/docs/VRO_Executive_SteerCo_Deck.pdf) · ([local copy](docs/VRO_Executive_SteerCo_Deck.pdf))
* **Recruiter Pitch, ATS CV Bullets & 60s Interview Story (EN/AR):** [`docs/RECRUITER_STORY_AR_EN.md`](docs/RECRUITER_STORY_AR_EN.md)
* **Main Portfolio Website:** [abdulaziz-auqab.github.io/project](https://abdulaziz-auqab.github.io/project)

> **Data & Visual Disclaimer:** All portfolio figures, initiative budgets, and regional ADKAR scores are an **Illustrative / Synthetic KSA Dataset** (`بيانات محاكاة استرشادية`) modeled on Saudi Vision 2030 VRO stage-gate practices. No confidential or proprietary government data is included. Architectural and cartographic visuals in `assets/` are **Conceptual Visuals**.

---

## Live Application Previews

### 1. Overview & Value Realization Waterfall (EN)
![VRO Overview & Value Bridge](docs/screenshots/app-overview-en.png)

### 2. Interactive Delay Cascade & Risk Simulator (DAG Stress Test)
![VRO Delay Cascade Simulator](docs/screenshots/app-simulator-en.png)

### 3. Full Bilingual RTL Arabic Command Center (العربية)
![VRO Arabic RTL Command Center](docs/screenshots/app-overview-ar.png)

---

## Core Capabilities Built into This Accelerator

1. **L0–L5 Stage-Gate Value Assurance:** Enforces strict separation between Target Value, Unapproved Pipeline (`L1–L2`), SteerCo-Committed Plan (`L3`), Operational Run-Rate (`L4`), and Finance-Audited Value (`L5`).
2. **Reconciled Value Waterfall Bridge & MECE Driver Tree:** Interactive SVG waterfall reconciling `SAR 186.5M → 169.0M → 121.7M → 58.0M` with clickable stage filtering and slide-over initiative inspection.
3. **BFS Dependency Cascade Simulator (DAG):** Stress-tests schedule slippage (`0–6 months`), portfolio budget variance (`-15%` to `+30%`), and regional change resistance (`0` to `-30` ADKAR pts) across an acyclic dependency network.
4. **16-Directorate ADKAR Readiness & 5×5 RAID Matrix:** Diagnoses the exact blocking ADKAR stage (*Awareness, Desire, Knowledge, Ability, Reinforcement*) across all 16 Saudi regions and links high-severity RAID items to SteerCo asks.
5. **1-Page Printable SteerCo Flash Report + 12-Slide Automated PDF Deck:** Both the in-app Flash Report and [`docs/VRO_Executive_SteerCo_Deck.pdf`](docs/VRO_Executive_SteerCo_Deck.pdf) read directly from [`data/vro_portfolio.json`](data/vro_portfolio.json) and `js/engine.js` so every chart and figure reconciles 100%.
6. **Executive Visuals & Motion Craft:** Custom Nano Banana architectural & 16-region cartographic visuals (`assets/`), a `1280×640` GitHub social banner (`assets/banners/github-social-preview-1280x640.png`), interactive SVG hover tooltips, and restrained GSAP 3.15.0 micro-motion with full `prefers-reduced-motion` support.

---

## الملخص التنفيذي بالعربية

* **الغرض:** أداة استشارية ثنائية اللغة (عربي / إنجليزي) مصممة لمعالجة الفجوة بين «الاستراتيجية على الورق» و«التنفيذ المدقق مالياً» في مكاتب تحقيق الرؤية (VRO) وبرامج التحول الوطنية.
* **النتيجة الرئيسية:** تكشف المحفظة الاسترشادية (186.5 مليون ريال عبر 4 ركائز و15 مبادرة و16 إدارة مناطقية) أن 121.7 مليون ريال قيد التشغيل الفعلي (L4) بينما المدقق مالياً (L5) لا يتجاوز 58.0 مليون ريال، مما يبرز فرصة فورية بقيمة 63.7 مليون ريال عبر تسريع التدقيق المالي وحسم 3 اختناقات حرجة.
* **المحتويات:** تطبيق ويب تفاعلي جاهز للنشر على GitHub Pages (`index.html`) + عرض تنفيذي من 12 شريحة PDF بأسلوب شركات الاستشارات (`docs/VRO_Executive_SteerCo_Deck.pdf`) + قصة الاستقطاب والـ CV (`docs/RECRUITER_STORY_AR_EN.md`).

---

## Local Verification & GitHub Pages Deployment

```bash
# 1. Sync JSON dataset to JS module (if data/vro_portfolio.json is edited)
python3 scripts/sync_data.py

# 2. Regenerate 12-slide 16:9 Executive PDF Deck
python3 scripts/build_deck.py

# 3. Run automated data, DAG, cascade math, and 12-page PDF checks
python3 tests/verify_model.py --with-pdf

# 4. Run locally
python3 -m http.server 8080
```

To publish live on GitHub Pages: push this repository to GitHub and enable **Settings → Pages → Deploy from branch (`main`, `/root`)**.

---

**Author:** Abdulaziz Auqab Alharbi (`عبدالعزيز عقاب الحربي`) · Bachelor of Business Administration (BBA), Qassim University · KSA Operations, PMO & Analytics · `abdulaziz.au.alharbi@gmail.com` · `+966 54 527 2673` · [abdulaziz-auqab.github.io/project](https://abdulaziz-auqab.github.io/project)
