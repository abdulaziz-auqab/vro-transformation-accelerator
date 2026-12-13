/*!
 * earth-hero.js: كرة أرضية تفاعلية تتجه إلى السعودية وعليها مدن الفعاليات.
 * بلا مكتبات: WebGL2 بمرور واحد يرسم الكرة بشعاع لكل بكسل (لا مضلعات)،
 * والصور طبقات تحمّل بالتدريج حسب ما تحتاجه الشاشة، والرسم عند الحاجة فقط.
 *
 *   const hero = EarthHero.create(element, { view: 'header', events: [...] });
 *
 * راجع README.md للخيارات.
 */
(function (root) {
  'use strict';

  const RAD = Math.PI / 180;
  const KSA = { lat: 23.9, lon: 45.1 };

  // ---------- الطبقات ----------
  // كل طبقة تطلب حين يزيد نصف قطر الكرة على الشاشة (بالبكسل الفعلي) عن حدّها.
  const LAYERS = {
    day2k: { file: 'earth-day-2k.webp', min: 0 },
    // الحد = نصف القطر الذي تصير عنده الطبقة الأدنى أقل من بكسل لكل بكسل:
    // r × 2π / 360 بكسل لكل درجة على الشاشة، مقابل دقة الصورة بالبكسل لكل درجة
    day4k: { file: 'earth-day-4k.webp', min: 400 },
    mena: { file: 'mena-day-60.webp', min: 900, win: [20, 75, 5, 45] },
    ksaHi: { file: 'ksa-day-120.webp', min: 3300, win: [32, 60, 12, 35], heavy: true },
    night: { file: 'earth-night-4k.webp', min: 0, night: true },
    ksaNight: { file: 'ksa-night.webp', min: 700, win: [32, 60, 12, 35], night: true },
    sdf: { file: 'ksa-border-sdf.png', min: 0, win: [32, 60, 12, 35] },
  };

  // ---------- المشاهد ----------
  // كل مشهد يعيد كاميرا: مركز الكرة على الشاشة (cx, cy) ونصف قطرها r بالبكسل،
  // والنقطة التي تواجه المشاهد (lat, lon).
  function tilted(target, w, h, r, fx, fy, top) {
    // الهدف عند (fx, fy) وحافة الكرة العليا عند top: الميل يحسب لا يخمّن
    const cy = top * h + r;
    const s = Math.max(-0.95, Math.min(0.95, (cy - fy * h) / r));
    return { lat: target.lat - Math.asin(s) / RAD, lon: target.lon, r, cx: fx * w, cy };
  }
  const VIEWS = {
    globe(w, h) {
      return { lat: 22, lon: 46, r: 0.43 * Math.min(w, h), cx: w / 2, cy: h / 2 };
    },
    header(w, h) {
      const wide = w / h > 1.2;
      const r = wide ? Math.max(w * 1.2, h * 1.9) : Math.max(h * 1.1, w * 1.5);
      return tilted(KSA, w, h, r, 0.5, wide ? 0.7 : 0.66, wide ? 0.34 : 0.3);
    },
    login(w, h) {
      if (w / h > 1.05) return { lat: 21, lon: 46, r: 0.46 * h, cx: w * 0.36, cy: h * 0.54 };
      return { lat: 22, lon: 46, r: Math.min(0.4 * w, 0.2 * h), cx: w / 2, cy: h * 0.28 };
    },
    ksa(w, h) {
      return { lat: KSA.lat, lon: KSA.lon, r: 2.9 * Math.max(w, h), cx: w / 2, cy: h / 2 };
    },
  };

  // ---------- المظللات ----------
  const VS = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0,1);}`;

  const FS = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uC;uniform float uR;uniform mat3 uM;
uniform sampler2D uDay,uMena,uKsa,uNight,uKsaN,uSdf;
uniform vec4 uMenaW,uKsaW;
uniform vec3 uMix;      // mena, ksa, ksaNight
uniform vec3 uSun;uniform int uMode;   // 0 نهار ثابت، 1 الشمس الآن، 2 ليل
uniform vec4 uBorder;   // rgb, alpha
uniform float uHi,uSdfK,uLineW,uStars,uAlpha;
const float PI=3.14159265;

vec4 tex(sampler2D t,vec4 w,vec2 ll,out float k){
  // ll بالدرجات، والنافذة w = (lon0, lon1, lat0, lat1)
  vec2 uv=vec2((ll.x-w.x)/(w.y-w.x),(w.w-ll.y)/(w.w-w.z));
  vec2 m=min(uv,1.-uv)*vec2(w.y-w.x,w.w-w.z);
  k=smoothstep(0.,.8,min(m.x,m.y));
  return textureGrad(t,uv,dFdx(uv),dFdy(uv));
}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}

void main(){
  vec2 xy=(gl_FragCoord.xy-uC)/uR;
  float d=length(xy);
  vec3 col=vec3(0);float a=uAlpha;
  vec3 Lv=normalize(vec3(-.45,.35,.82));
  if(d<1.+2./uR){
    float z=sqrt(max(0.,1.-d*d));
    vec3 P=uM*vec3(xy,z);
    float lat=asin(clamp(P.z,-1.,1.)),lon=atan(P.y,P.x);
    vec2 ll=vec2(lon,lat)/PI*180.;
    vec2 uv=vec2(lon/(2.*PI)+.5,.5-lat/PI);
    vec2 gx=dFdx(uv),gy=dFdy(uv);gx.x-=floor(gx.x+.5);gy.x-=floor(gy.x+.5);
    vec3 day=textureGrad(uDay,uv,gx,gy).rgb;
    float k;
    if(uMix.x>0.){vec3 c=tex(uMena,uMenaW,ll,k).rgb;day=mix(day,c,k*uMix.x);}
    if(uMix.y>0.){vec3 c=tex(uKsa,uKsaW,ll,k).rgb;day=mix(day,c,k*uMix.y);}
    float lights=0.;
    if(uMode>0){
      lights=textureGrad(uNight,uv,gx,gy).r;
      if(uMix.z>0.){float l=tex(uKsaN,uKsaW,ll,k).r;lights=mix(lights,l,k*uMix.z);}
      lights=pow(lights,1.6);
    }
    // حدود المملكة وما داخلها
    float sd=(tex(uSdf,uKsaW,ll,k).r-.5)*uSdfK;   // بالدرجات، موجب في الداخل
    float inK=k>.5?smoothstep(-.02,.02,sd):0.;
    float fw=max(fwidth(sd),1e-5);
    float line=k>.5?1.-smoothstep(uLineW*.5-.5,uLineW*.5+.5,abs(sd)/fw):0.;
    day*=mix(1.,.62,uHi*(1.-inK));
    vec3 lit;
    if(uMode==0){
      float lam=max(dot(vec3(xy,z),Lv),0.);
      lit=day*(.2+.92*pow(lam,.8));
      lit+=pow(1.-z,3.)*vec3(.35,.59,1.)*.55;
    }else if(uMode==1){
      float lam=dot(P,uSun);
      float dayW=smoothstep(-.1,.18,lam);
      lit=day*(.05+1.02*dayW)+lights*vec3(1.,.8,.52)*1.5*(1.-dayW);
      lit+=pow(1.-z,3.)*vec3(.35,.59,1.)*.55*(.15+smoothstep(-.3,.2,lam));
    }else{
      lit=day*.075+lights*vec3(1.,.8,.52)*mix(1.25,1.9,inK);
      lit+=pow(1.-z,3.)*vec3(.3,.5,1.)*.32;
    }
    lit=mix(lit,uBorder.rgb,line*uBorder.a);
    float edge=clamp((1.-d)*uR+.5,0.,1.);
    col=lit*edge;a=max(a,edge);
    if(edge<1.){float h=exp(-(d-1.)*28.)*.75*(1.-edge);col+=h*vec3(.27,.51,1.)*(uMode==2?.45:1.);a=max(a,h);}
  }else{
    float k=clamp(dot(xy/d,Lv.xy)*.5+.6,0.,1.);
    if(uMode!=0)k=.55;
    float h=exp(-(d-1.)*28.)*.75*k*(uMode==2?.45:1.);
    col=h*vec3(.27,.51,1.);a=max(a,h);
    if(uStars>0.){
      vec2 cell=floor(gl_FragCoord.xy/2.);
      float s=hash(cell);
      if(s>.9993){float b=hash(cell+7.1);float v=.18+.5*b*b;col+=vec3(v)*uStars*(1.-h);a=max(a,v*uStars);}
    }
  }
  o=vec4(col,a);
}`;

  // نقاط المدن: نفس الإسقاط على الرأس
  const PVS = `#version 300 es
in vec2 ll;in float big;
uniform mat3 uMt;uniform vec2 uC,uRes;uniform float uR,uDpr;
out float vA;
void main(){
  vec2 r=ll*0.0174532925;
  vec3 P=vec3(cos(r.y)*cos(r.x),cos(r.y)*sin(r.x),sin(r.y));
  vec3 q=uMt*P;
  vec2 s=uC+uR*q.xy;
  gl_Position=vec4(s/uRes*2.-1.,0,1);
  vA=smoothstep(.0,.12,q.z);
  gl_PointSize=(big>.5?3.:2.)*uDpr*(q.z>0.?1.:0.);
}`;
  const PFS = `#version 300 es
precision mediump float;in float vA;out vec4 o;uniform float uOn;
void main(){float d=length(gl_PointCoord-.5);float a=(1.-smoothstep(.3,.5,d))*vA*uOn;o=vec4(vec3(1)*a*.55,a*.55);}`;

  const CSS = `
.eh{position:relative;overflow:hidden;background:#000 center/cover no-repeat;contain:layout paint}
.eh canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y;cursor:grab}
.eh canvas:active{cursor:grabbing}
.eh.eh-transparent{background-color:transparent}
.eh-layer{position:absolute;inset:0;pointer-events:none}
.eh-ev{all:unset;position:absolute;top:0;left:0;pointer-events:auto;cursor:pointer;display:block;width:0;height:0;will-change:transform;transition:opacity .25s}
.eh-ev[data-hidden]{opacity:0;pointer-events:none}
.eh-dot{position:absolute;width:var(--d,12px);height:var(--d,12px);margin:calc(var(--d,12px)/-2) 0 0 calc(var(--d,12px)/-2);border-radius:50%;background:var(--eh-accent,#34c759);box-shadow:0 0 0 2px #fff,0 1px 4px rgba(0,0,0,.5);transition:transform .3s cubic-bezier(.2,0,0,1) calc(var(--i,0)*40ms),opacity .2s}
@media (pointer:coarse){.eh-dot::before{content:"";position:absolute;inset:-8px;border-radius:50%}}
.eh-wait .eh-dot{transform:scale(0)}
.eh-ev:hover .eh-dot{transform:scale(1.25);transition-delay:0s}
.eh-nopulse .eh-ring{display:none}
.eh-layer[data-sel] .eh-ev:not([data-sel]) .eh-dot{opacity:.5}
.eh-ev[data-sel] .eh-lbl{opacity:1}
.eh-ring{position:absolute;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;border:2px solid var(--eh-accent,#34c759);animation:eh-pulse 2.4s cubic-bezier(.2,.6,.3,1) infinite}
@keyframes eh-pulse{from{transform:scale(1);opacity:.9}to{transform:scale(3.4);opacity:0}}
.eh-lbl{position:absolute;top:-10px;right:14px;white-space:nowrap;direction:rtl;text-align:right;
  pointer-events:none;font:500 13px/1.35 var(--eh-font,"IBM Plex Sans Arabic",-apple-system,"SF Arabic",sans-serif);color:#fff;
  background:rgba(12,14,18,.72);border:1px solid rgba(255,255,255,.14);border-radius:8px;padding:4px 9px;transition:opacity .2s}
.eh-lbl b{display:block;font-weight:600;font-size:14px}
.eh-lbl span{color:rgba(255,255,255,.72);font-variant-numeric:tabular-nums}
.eh-ev[data-side="r"] .eh-lbl{right:auto;left:14px}
.eh-ev[data-nolabel] .eh-lbl{opacity:0}
.eh-ev:hover .eh-lbl,.eh-ev:focus-visible .eh-lbl{opacity:1;z-index:2}
.eh-ev:focus-visible .eh-dot,.eh-ev[data-sel] .eh-dot{box-shadow:0 0 0 2px #fff,0 0 0 5px var(--eh-accent,#34c759)}
.eh canvas{transition:opacity .7s cubic-bezier(.2,0,0,1)}
.eh-fade canvas{opacity:0}
@media (prefers-reduced-motion:reduce){.eh-ring{animation:none;opacity:0}.eh-ev,.eh-dot,.eh canvas{transition:none}}
`;

  // ---------- أدوات ----------
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 5);   // يبدأ بسرعته ويهدأ حتى يقف، بلا ارتداد
  const lonDelta = (a, b) => ((b - a + 540) % 360) - 180;

  function basis(lat, lon) {
    const la = lat * RAD, lo = lon * RAD;
    const c = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    const e = [-Math.sin(lo), Math.cos(lo), 0];
    const n = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]];
    return { e, n, c };
  }
  function sunDir(t) {
    const n = (t - Date.UTC(2000, 0, 1, 12)) / 864e5;
    const g = (357.529 + 0.98560028 * n) * RAD, q = 280.459 + 0.98564736 * n;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, ob = (23.439 - 3.6e-7 * n) * RAD;
    const dec = Math.asin(Math.sin(ob) * Math.sin(L));
    const ra = Math.atan2(Math.cos(ob) * Math.sin(L), Math.cos(L));
    const gmst = (280.46061837 + 360.98564736629 * n) % 360;
    const lon = (((ra / RAD - gmst + 540) % 360) - 180) * RAD;
    return [Math.cos(dec) * Math.cos(lon), Math.cos(dec) * Math.sin(lon), Math.sin(dec)];
  }
  const fmtDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
    return isNaN(d) ? iso : d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' });
  };

  let cssDone = false;
  function injectCss() {
    if (cssDone) return;
    cssDone = true;
    const s = document.createElement('style');
    s.id = 'earth-hero-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  // ---------- المكوّن ----------
  function create(host, opts) {
    opts = Object.assign({
      assets: 'assets/',       // مجلد الصور، أو كائن {اسم الملف: رابط}
      view: 'header',          // header | login | globe | ksa
      mode: null,              // day | live | night (الافتراضي من المشهد)
      events: [],
      cities: 'major',         // all | major | none: نقاط المدن الخافتة
      border: true,
      labels: true,            // أسماء الفعاليات بجوار النقاط (false: تظهر بالمرور والتركيز فقط)
      highlight: null,         // تخفيت ما خارج المملكة (الافتراضي من المشهد)
      stars: true,
      transparent: false,
      intro: true,             // true: من الكرة كاملة إلى المشهد، 'subtle': دوران قصير يستقر، false: بلا دخول
      pulse: true,             // نبض حول نقطة الفعالية
      home: false,             // بعد السحب تعود الأرض إلى المشهد
      drag: true,
      wheel: false,            // التكبير بالعجلة يخطف تمرير الصفحة، فهو مطفأ افتراضا
      maxDpr: 2,
      saveData: null,          // true يوقف أثقل الطبقات
      poster: null,            // صورة تظهر قبل أول رسم وبدل WebGL إن غاب
      onEvent: null,
      layers: null,            // تبديل طبقة أو إيقافها: { mena: { file, win }, ksaHi: null }
      shade: null,             // خلفية CSS بين الكرة والعلامات، مثل تدرج يحمي قراءة النص
    }, opts || {});
    const LAY = Object.assign({}, LAYERS, opts.layers);
    const viewName = opts.view;
    const mode = opts.mode || (viewName === 'login' ? 'night' : 'day');
    const MODE = { day: 0, live: 1, night: 2 }[mode] ?? 0;
    const highlight = opts.highlight ?? (viewName === 'header' ? 0.55 : 0);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saveData = opts.saveData ?? !!(navigator.connection && navigator.connection.saveData);

    injectCss();
    host.classList.add('eh');
    if (opts.transparent) host.classList.add('eh-transparent');
    if (opts.poster) host.style.backgroundImage = `url("${opts.poster}")`;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const layer = document.createElement('div');
    layer.className = 'eh-layer';
    host.append(canvas, layer);
    if (opts.shade) {
      const sh = document.createElement('div');
      sh.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      sh.style.background = opts.shade;
      host.insertBefore(sh, layer);
    }

    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) {
      // بلا WebGL2 تبقى الصورة الثابتة والعلامات لا ترسم
      canvas.remove();
      return { destroy() { layer.remove(); }, ok: false };
    }

    const url = (f) => (typeof opts.assets === 'string' ? opts.assets.replace(/\/?$/, '/') + f : opts.assets[f]);
    let W = 1, H = 1, dpr = 1, scale = 1, cam = null, target = null;
    let anim = null, inertia = null, raf = 0, visible = true, alive = true, dirty = true;
    let cityData = null, cityCount = 0;
    const tex = {}, mix = { mena: 0, ksaHi: 0, ksaNight: 0 }, mixTo = { mena: 0, ksaHi: 0, ksaNight: 0 };
    let win = { ksa: LAY.sdf.win };
    let sdfK = 0.375, ready = false, sdfReady = false;

    // ----- البرامج -----
    // الترجمة بلا انتظار: أي سؤال عن حالة البرنامج يوقف الصفحة حتى تنتهي ترجمته (نحو 60 جزءا من الثانية)،
    // فلا يسأل إلا حين يقول KHR_parallel_shader_compile إنها انتهت
    const pc = gl.getExtension('KHR_parallel_shader_compile');
    function prog(vs, fs, attrs) {
      const p = gl.createProgram(), sh = [];
      for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const x = gl.createShader(t);
        gl.shaderSource(x, src);
        gl.compileShader(x);
        gl.attachShader(p, x);
        sh.push(x);
      }
      attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      return { p, sh, u: null };
    }
    function linked(P) {
      if (P.u) return true;
      if (pc && !gl.getProgramParameter(P.p, pc.COMPLETION_STATUS_KHR)) return false;
      if (!gl.getProgramParameter(P.p, gl.LINK_STATUS)) {
        const log = P.sh.map((x) => gl.getShaderInfoLog(x)).join('\n') + gl.getProgramInfoLog(P.p);
        throw new Error('earth-hero: ' + log);
      }
      const u = {};
      const n = gl.getProgramParameter(P.p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(P.p, i).name; u[name] = gl.getUniformLocation(P.p, name); }
      P.u = u;
      return true;
    }
    let G, Pt, quad, vao, pvao, aniso;
    function initGL() {
      G = prog(VS, FS, ['p']);
      Pt = prog(PVS, PFS, ['ll', 'big']);
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      // نسيج أسود 1×1 لكل وحدة حتى تصل صورتها
      const blank = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, blank);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      const sdfBlank = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, sdfBlank);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      for (const k of ['day', 'mena', 'ksa', 'night', 'ksaN']) tex[k] = tex[k] || blank;
      tex.sdf = tex.sdf || sdfBlank;
      if (cityData) uploadCities();
    }

    // الرفع إلى البطاقة على شرائح: صورة 3360×2760 دفعة واحدة تحجز الصفحة نحو 100 جزء من الثانية،
    // وعلى شرائح من مليوني بكسل لا تتجاوز الشريحة بضعة أجزاء. وفك الصورة نفسه خارج الصفحة (createImageBitmap)
    const BMP = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' };
    function texParams(mipmap) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (mipmap) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      }
    }
    function uploadWhole(src, mipmap) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, src);
      texParams(mipmap);
      return t;
    }
    const later = (fn) => (root.requestIdleCallback ? requestIdleCallback(fn, { timeout: 120 }) : setTimeout(fn, 16));
    async function uploadSliced(bmp, mipmap) {
      const w = bmp.width, h = bmp.height;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, mipmap ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, gl.RGB8, w, h);
      const rows = Math.max(64, Math.floor(2e6 / w));
      for (let y = 0; y < h; y += rows) {
        const n = Math.min(rows, h - y);
        const slice = await createImageBitmap(bmp, 0, y, w, n, BMP);
        await new Promise(later);
        if (!alive || gl.isContextLost()) { slice.close(); return null; }
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, n, gl.RGB, gl.UNSIGNED_BYTE, slice);
        slice.close();
      }
      gl.bindTexture(gl.TEXTURE_2D, t);
      texParams(mipmap);
      return t;
    }

    // ----- التحميل بالتدريج -----
    const asked = new Set(), have = new Set();
    async function decode(src) {
      if (root.createImageBitmap && root.fetch) {
        try {
          const r = await fetch(src, { mode: 'cors' });
          if (r.ok) return await createImageBitmap(await r.blob(), BMP);
        } catch (e) { /* يكمل بالصورة العادية */ }
      }
      const img = new Image();
      img.decoding = 'async';
      if (/^https?:/.test(src) && !src.startsWith(location.origin)) img.crossOrigin = 'anonymous';
      img.src = src;
      await img.decode();
      return img;
    }
    async function want(name) {
      if (asked.has(name)) return;
      asked.add(name);
      const L = LAY[name];
      const slot = { day2k: 'day', day4k: 'day', mena: 'mena', ksaHi: 'ksa', night: 'night', ksaNight: 'ksaN', sdf: 'sdf' }[name];
      try {
        const src = await decode(url(L.file));
        if (!alive) return;
        let t;
        try {
          t = src.close && src.width * src.height > 2.2e6 ? await uploadSliced(src, name !== 'sdf') : uploadWhole(src, name !== 'sdf');
        } catch (e) {
          t = uploadWhole(src, name !== 'sdf');
        }
        if (src.close) src.close();
        if (!t || !alive) return;
        if (name === 'day2k' && have.has('day4k')) { gl.deleteTexture(t); return; }
        tex[slot] = t;
        have.add(name);
        if (name in mixTo) mixTo[name] = 1;
        if (name === 'sdf') sdfReady = true;
        if (slot === 'day' && !ready) { ready = true; host.style.backgroundImage = 'none'; }
        request();
      } catch (e) {
        asked.delete(name);
      }
    }
    function pickLayers() {
      const rp = cam.r * dpr * scale;
      want('day2k');
      if (opts.border || highlight) want('sdf');
      if (MODE > 0) want('night');
      for (const n of ['day4k', 'mena', 'ksaHi', 'ksaNight']) {
        const L = LAY[n];
        if (!L) continue;
        if (L.night && MODE === 0) continue;
        if (L.heavy && saveData) continue;
        if (rp >= L.min && ksaOnScreen(L.win)) want(n);
      }
    }
    function ksaOnScreen(w) {
      if (!w) return true;
      const p = project((w[2] + w[3]) / 2, (w[0] + w[1]) / 2);
      return p.z > 0 && p.x > -W && p.x < 2 * W && p.y > -H && p.y < 2 * H;
    }

    // ----- المدن -----
    function loadCities() {
      if (typeof opts.assets !== 'string' && !opts.assets['ksa.json']) return Promise.resolve(null);
      const src = url('ksa.json');
      return (src.startsWith('data:') ? Promise.resolve(JSON.parse(decodeURIComponent(escape(atob(src.split(',')[1]))))) : fetch(src).then((r) => r.json()))
        .then((d) => {
          cityData = d;
          sdfK = 255 / 127 * d.sdfRange / d.sdfPxPerDeg;
          if (gl && G) uploadCities();
          resolveEvents();
          request();
          return d;
        }).catch(() => null);
    }
    let pbuf;
    function uploadCities() {
      if (opts.cities === 'none') return;
      const list = cityData.cities.filter((c) => opts.cities !== 'major' || c[5]);
      const a = new Float32Array(list.length * 3);
      list.forEach((c, i) => { a[i * 3] = c[4]; a[i * 3 + 1] = c[3]; a[i * 3 + 2] = c[5]; });
      cityCount = list.length;
      pvao = gl.createVertexArray();
      gl.bindVertexArray(pvao);
      pbuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pbuf);
      gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
      gl.bindVertexArray(null);
    }

    // ----- الفعاليات -----
    let events = [];
    function findCity(name) {
      if (!cityData) return null;
      const [n, region] = String(name).split('|').map((s) => s.trim());
      return cityData.cities.find((c) => (c[0] === n || c[1].toLowerCase() === n.toLowerCase()) && (!region || c[2] === region));
    }
    function setEvents(list) {
      events.forEach((e) => e.el.remove());
      let events_i = 0;
      events = (list || []).map((ev) => {
        const el = document.createElement(ev.url ? 'a' : 'button');
        el.className = 'eh-ev';
        if (ev.url) el.href = ev.url; else el.type = 'button';
        el.innerHTML = '<span class="eh-ring"></span><span class="eh-dot"></span><span class="eh-lbl"><b></b><span></span></span>';
        el.querySelector('b').textContent = ev.title || '';
        if (ev.size) el.style.setProperty('--d', ev.size + 'px');
        el.style.setProperty('--i', events_i++);
        el.addEventListener('click', (e) => {
          if (opts.onEvent) { e.preventDefault(); opts.onEvent(ev); }
        });
        layer.appendChild(el);
        return { ev, el, lat: ev.lat, lon: ev.lon, w: 0 };
      });
      resolveEvents();
      request();
    }
    function resolveEvents() {
      for (const e of events) {
        const c = e.ev.city != null && e.ev.lat == null ? findCity(e.ev.city) : null;
        if (c) { e.lat = c[3]; e.lon = c[4]; }
        const place = e.ev.place || (c ? c[0] : e.ev.city || '');
        const when = fmtDate(e.ev.date);
        const sub = e.ev.sub != null ? e.ev.sub : [place, when].filter(Boolean).join(' · ');
        e.el.querySelector('.eh-lbl span').textContent = sub;
        e.el.setAttribute('aria-label', e.ev.label || [e.ev.title, e.ev.sub != null ? e.ev.sub : place, when].filter(Boolean).join('، '));
        e.w = 0;
      }
    }
    function placeEvents() {
      // أولا مواضع النقاط، ثم الملصقات بحيث لا يغطي ملصق نقطة ولا ملصقا آخر
      const boxes = [], shown = [];
      for (const e of events) {
        const p = e.lat == null ? null : project(e.lat, e.lon);
        if (!p || !(p.z > 0.08 && p.x > -20 && p.x < W + 20 && p.y > -20 && p.y < H + 20)) { e.el.dataset.hidden = ''; continue; }
        delete e.el.dataset.hidden;
        e.el.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
        boxes.push({ x0: p.x - 9, x1: p.x + 9, y0: p.y - 9, y1: p.y + 9 });
        shown.push([e, p]);
      }
      // الملصق إلى يسار النقطة، فإن تداخل فإلى يمينها، فإن تداخل أخفي وبقي بالمرور والتركيز.
      // الأسبق في القائمة أولى بالمكان
      shown.sort((a, b) => (b[0].el.dataset.sel != null) - (a[0].el.dataset.sel != null));
      for (const [e, p] of shown) {
        if (!opts.labels && e.el.dataset.sel == null) { e.el.dataset.nolabel = ''; continue; }
        if (!e.w) { const l = e.el.querySelector('.eh-lbl'); e.w = l.offsetWidth; e.h = l.offsetHeight; }
        const y0 = p.y - 10, y1 = y0 + e.h;
        const own = (q) => Math.abs(q.x0 + 9 - p.x) < 0.01 && Math.abs(q.y0 + 9 - p.y) < 0.01;
        const free = (x0, x1) => x0 > 4 && x1 < W - 4 && !boxes.some((q) => !own(q) && x0 < q.x1 && x1 > q.x0 && y0 < q.y1 && y1 > q.y0);
        const L = [p.x - 14 - e.w, p.x - 14], R = [p.x + 14, p.x + 14 + e.w];
        const side = free(...L) ? L : free(...R) ? R : null;
        if (!side) { e.el.dataset.nolabel = ''; continue; }
        delete e.el.dataset.nolabel;
        if (side === R) e.el.dataset.side = 'r'; else delete e.el.dataset.side;
        boxes.push({ x0: side[0], x1: side[1], y0, y1 });
      }
    }

    // ----- الكاميرا -----
    function project(lat, lon) {
      const B = basis(cam.lat, cam.lon);
      const la = lat * RAD, lo = lon * RAD;
      const P = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
      const dot = (a) => a[0] * P[0] + a[1] * P[1] + a[2] * P[2];
      return { x: cam.cx + cam.r * dot(B.e), y: cam.cy - cam.r * dot(B.n), z: dot(B.c) };
    }
    function viewCam(name) { return (typeof name === 'function' ? name : VIEWS[name] || VIEWS.header)(W, H); }
    function fly(to, ms, curve) {
      const from = Object.assign({}, cam);
      if (reduced || !ms) { cam = Object.assign({}, to); anim = null; request(); return; }
      anim = { from, to, t0: performance.now(), ms, curve: curve || ease };
      request();
    }
    function step(now) {
      let moving = false;
      if (anim) {
        const t = clamp((now - anim.t0) / anim.ms, 0, 1), k = anim.curve(t), f = anim.from, g = anim.to;
        cam = {
          lat: f.lat + (g.lat - f.lat) * k,
          lon: f.lon + lonDelta(f.lon, g.lon) * k,
          r: Math.exp(Math.log(f.r) + (Math.log(g.r) - Math.log(f.r)) * k),
          cx: f.cx + (g.cx - f.cx) * k,
          cy: f.cy + (g.cy - f.cy) * k,
        };
        if (t >= 1) { anim = null; layer.classList.remove('eh-wait'); } else moving = true;
      }
      if (inertia) {
        cam.lon += inertia.vx; cam.lat = clamp(cam.lat + inertia.vy, -85, 85);
        inertia.vx *= 0.92; inertia.vy *= 0.92;
        if (Math.abs(inertia.vx) + Math.abs(inertia.vy) < 0.002) inertia = null; else moving = true;
      }
      for (const k in mix) {
        if (mix[k] !== mixTo[k]) { mix[k] = Math.min(mixTo[k], mix[k] + (reduced ? 1 : 0.06)); moving = true; }
      }
      return moving;
    }

    // ----- الرسم -----
    function resize() {
      const r = host.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      dpr = Math.min(root.devicePixelRatio || 1, opts.maxDpr);
      const changed = w !== W || h !== H;
      W = w; H = h;
      canvas.width = Math.round(W * dpr * scale);
      canvas.height = Math.round(H * dpr * scale);
      if (changed && cam) {
        // إعادة حساب المشهد بالمقاس الجديد مع إبقاء ما أداره المستخدم
        const v = viewCam(target || viewName);
        cam = Object.assign(v, { lat: cam.lat, lon: cam.lon });
      }
      dirty = true;
      request();
    }
    let slow = 0, last = 0;
    function frame(now) {
      raf = 0;
      if (!alive || !visible) return;
      const moving = step(now);
      // دقة متكيفة: إن ثقل الرسم أثناء الحركة ننزل الدقة قليلا، ونعيدها حين يهدأ
      if (moving && last) {
        const dt = now - last;
        slow = dt > 26 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 8 && scale > 0.6) { scale = Math.max(0.6, scale - 0.1); slow = 0; resize(); }
      } else if (!moving && scale < 1) { scale = 1; resize(); }
      last = moving ? now : 0;
      if (ready && linked(G) && linked(Pt)) draw();
      else if (ready) { request(); return; }
      placeEvents();
      pickLayers();
      if (moving) request();
    }
    function draw() {
      const s = dpr * scale, B = basis(cam.lat, cam.lon);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, opts.transparent ? 0 : 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(G.p);
      const u = G.u;
      gl.uniform2f(u.uC, cam.cx * s, (H - cam.cy) * s);
      gl.uniform1f(u.uR, cam.r * s);
      gl.uniformMatrix3fv(u.uM, false, [...B.e, ...B.n, ...B.c]);
      const units = [['uDay', 'day'], ['uMena', 'mena'], ['uKsa', 'ksa'], ['uNight', 'night'], ['uKsaN', 'ksaN'], ['uSdf', 'sdf']];
      units.forEach(([name, k], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[k]); gl.uniform1i(u[name], i); });
      gl.uniform4fv(u.uMenaW, (LAY.mena || LAYERS.mena).win);
      gl.uniform4fv(u.uKsaW, win.ksa);
      gl.uniform3f(u.uMix, mix.mena, mix.ksaHi, mix.ksaNight);
      gl.uniform3fv(u.uSun, sunDir(Date.now()));
      gl.uniform1i(u.uMode, MODE);
      const bc = MODE === 2 ? [1, 0.86, 0.6, 0.55] : [1, 1, 1, 0.8];
      gl.uniform4f(u.uBorder, bc[0], bc[1], bc[2], opts.border ? bc[3] : 0);
      gl.uniform1f(u.uHi, sdfReady ? highlight : 0);
      gl.uniform1f(u.uSdfK, sdfK);
      gl.uniform1f(u.uLineW, 1.3 * s);
      gl.uniform1f(u.uStars, opts.stars ? 1 : 0);
      gl.uniform1f(u.uAlpha, opts.transparent ? 0 : 1);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (pvao && cityCount) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(Pt.p);
        const pu = Pt.u;
        // مصفوفة تحويل العالم إلى إحداثيات الكاميرا: صفوفها e وn وc
        gl.uniformMatrix3fv(pu.uMt, true, [...B.e, ...B.n, ...B.c]);
        gl.uniform2f(pu.uC, cam.cx * s, (H - cam.cy) * s);
        gl.uniform2f(pu.uRes, canvas.width, canvas.height);
        gl.uniform1f(pu.uR, cam.r * s);
        gl.uniform1f(pu.uDpr, s);
        // النقاط تظهر حين تكبر المملكة على الشاشة، وتختفي في الكرة البعيدة
        gl.uniform1f(pu.uOn, clamp((cam.r - 500) / 700, 0, 1) * (MODE === 2 ? 0.6 : 1));
        gl.bindVertexArray(pvao);
        gl.drawArrays(gl.POINTS, 0, cityCount);
        gl.disable(gl.BLEND);
      }
      gl.bindVertexArray(null);
    }
    function request() { if (!raf && alive && visible) raf = requestAnimationFrame(frame); }

    // ----- اللمس والسحب -----
    let drag = null;
    function onDown(e) {
      if (!opts.drag || e.button > 0) return;
      anim = null; inertia = null;
      drag = { x: e.clientX, y: e.clientY, t: performance.now(), vx: 0, vy: 0, id: e.pointerId, moved: false };
    }
    function onMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 4) return;
        // على اللمس: السحب العمودي يمرّر الصفحة، والأفقي يدير الكرة
        if (e.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
        drag.moved = true;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* مؤشر غير نشط */ }
      }
      const k = 1 / RAD / cam.r;
      const vx = -dx * k / Math.max(Math.cos(cam.lat * RAD), 0.3), vy = dy * k;
      cam.lon += vx; cam.lat = clamp(cam.lat + vy, -85, 85);
      drag.vx = vx; drag.vy = vy; drag.x = e.clientX; drag.y = e.clientY;
      request();
    }
    function onUp() {
      if (drag && drag.moved && opts.home) { inertia = null; fly(viewCam(target || viewName), 1100, easeOut); drag = null; return; }
      if (drag && drag.moved && !reduced) inertia = { vx: drag.vx, vy: drag.vy };
      drag = null;
      request();
    }
    function onWheel(e) {
      if (!opts.wheel) return;
      e.preventDefault();
      anim = null;
      const f = Math.exp(-e.deltaY * 0.0015);
      // التكبير حول المؤشر: النقطة تحته تبقى تحته
      const rc = host.getBoundingClientRect(), mx = e.clientX - rc.left, my = e.clientY - rc.top;
      cam.r = clamp(cam.r * f, 0.25 * Math.min(W, H), 12 * Math.max(W, H));
      cam.cx = mx + (cam.cx - mx) * f; cam.cy = my + (cam.cy - my) * f;
      request();
    }
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    // ----- الرؤية والمقاس وفقد السياق -----
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const io = new IntersectionObserver((en) => { visible = en[0].isIntersecting; if (visible) request(); });
    io.observe(host);
    const onVis = () => { visible = !document.hidden; if (visible) request(); };
    document.addEventListener('visibilitychange', onVis);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
    canvas.addEventListener('webglcontextrestored', () => {
      for (const k in tex) delete tex[k];
      for (const k in mix) { mix[k] = 0; mixTo[k] = 0; }
      ready = false; sdfReady = false; asked.clear(); have.clear();
      initGL();
      request();
    });
    // عرض الملصق يتغير حين يصل خط الموقع، فيقاس من جديد
    const onFonts = () => { events.forEach((e) => { e.w = 0; }); request(); };
    if (document.fonts) document.fonts.addEventListener('loadingdone', onFonts);
    // وضع «الشمس الآن» يتغير ببطء: إعادة رسم كل دقيقة تكفي
    const tick = MODE === 1 ? setInterval(request, 60000) : 0;

    // ----- البدء -----
    initGL();
    resize();
    const final = viewCam(viewName);
    const subtle = opts.intro === 'subtle';
    cam = !opts.intro || reduced || viewName === 'globe' ? final
      : subtle ? Object.assign({}, final, { lon: final.lon - 12, r: final.r * 0.93 })
      : Object.assign(VIEWS.globe(W, H), { lon: final.lon - 35 });
    if (!opts.pulse) layer.classList.add('eh-nopulse');
    if (cam !== final) layer.classList.add('eh-wait');
    if (subtle && cam !== final) host.classList.add('eh-fade');
    want('day2k');
    loadCities();
    setEvents(opts.events);
    if (cam !== final && subtle) {
      // الدخول الهادئ: تظهر الأرض مع أول رسم، ثم تستقر في 1.7 ثانية وهي تهدأ
      const go = () => { if (!ready) return setTimeout(go, 50); host.classList.remove('eh-fade'); fly(viewCam(target || viewName), 1700, easeOut); };
      go();
    } else if (cam !== final) setTimeout(() => fly(viewCam(viewName), 2600), 350);
    request();

    return {
      ok: true,
      /** يطير إلى مشهد باسمه، أو إلى مدينة بالاسم */
      go(name, ms = 1800) {
        if (VIEWS[name]) { target = name; fly(viewCam(name), ms); return; }
        const c = findCity(name);
        if (!c) return;
        target = (w, h) => ({ lat: c[3], lon: c[4], r: 4 * Math.max(w, h), cx: w / 2, cy: h / 2 });
        fly(viewCam(target), ms);
      },
      setEvents,
      /** يطير إلى مشهد تحسبه دالة (w, h) => كاميرا، ويبقى المشهد عند تغير المقاس */
      fly(fn, ms = 1400) { target = fn; fly(viewCam(fn), ms, easeOut); },
      /** يميز فعالية بمعرفها id (null يلغي التمييز)، فيبقى اسمها ظاهرا وتخفت الباقيات */
      select(id) {
        for (const e of events) { if (id != null && e.ev.id === id) e.el.dataset.sel = ''; else delete e.el.dataset.sel; }
        if (id != null) layer.dataset.sel = ''; else delete layer.dataset.sel;
        request();
      },
      project: (lat, lon) => project(lat, lon),
      cities: () => (cityData ? cityData.cities.map((c) => ({ name: c[0], en: c[1], region: c[2], lat: c[3], lon: c[4], major: !!c[5] })) : []),
      destroy() {
        alive = false;
        cancelAnimationFrame(raf);
        clearInterval(tick);
        ro.disconnect(); io.disconnect();
        document.removeEventListener('visibilitychange', onVis);
        if (document.fonts) document.fonts.removeEventListener('loadingdone', onFonts);
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        canvas.remove(); layer.remove();
        host.classList.remove('eh', 'eh-transparent');
      },
    };
  }

  root.EarthHero = { create, views: VIEWS, tilted };
})(typeof window !== 'undefined' ? window : this);
