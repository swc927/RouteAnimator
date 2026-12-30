// Route Animator by SWC
// Vanilla JS app that: loads an image, picks a route colour, lets user pick start and end,
// traces a path using A* restricted to pixels near that colour, and animates a glowing stroke.

const els = {
  file: document.getElementById("fileInput"),
  bg: document.getElementById("bgCanvas"),
  overlay: document.getElementById("overlayCanvas"),
  pickColor: document.getElementById("pickColor"),
  pickedSwatch: document.getElementById("pickedSwatch"),
  manualColor: document.getElementById("manualColor"),
  tol: document.getElementById("tolerance"),
  tolVal: document.getElementById("tolVal"),
  pickStart: document.getElementById("pickStart"),
  pickEnd: document.getElementById("pickEnd"),
  swapDir: document.getElementById("swapDir"),
  traceBtn: document.getElementById("traceBtn"),
  animateBtn: document.getElementById("animateBtn"),
  stopBtn: document.getElementById("stopBtn"),
  glowColor: document.getElementById("glowColor"),
  strokeWidth: document.getElementById("strokeWidth"),
  strokeVal: document.getElementById("strokeVal"),
  speed: document.getElementById("speed"),
  speedVal: document.getElementById("speedVal"),
  bgBlur: document.getElementById("bgBlur"),
  blurVal: document.getElementById("blurVal"),
  downloadWebM: document.getElementById("downloadWebM"),
  downloadEmbed: document.getElementById("downloadEmbed"),
  // Advanced
  mode: document.getElementById("mode"),
  tailLen: document.getElementById("tailLen"),
  tailVal: document.getElementById("tailVal"),
  glowIntensity: document.getElementById("glowIntensity"),
  glowIntVal: document.getElementById("glowIntVal"),
  headSize: document.getElementById("headSize"),
  headSizeVal: document.getElementById("headSizeVal"),
  arrowHead: document.getElementById("arrowHead"),
  pulseHead: document.getElementById("pulseHead"),
  loop: document.getElementById("loop"),
  loopDelay: document.getElementById("loopDelay"),
  easing: document.getElementById("easing"),
  epsilon: document.getElementById("epsilon"),
  epsVal: document.getElementById("epsVal"),
  sampleStep: document.getElementById("sampleStep"),
  sampleVal: document.getElementById("sampleVal"),
  bgDim: document.getElementById("bgDim"),
  dimVal: document.getElementById("dimVal"),
  glowColorA: document.getElementById("glowColorA"),
  glowColorB: document.getElementById("glowColorB"),
  blendAB: document.getElementById("blendAB"),
  savePreset: document.getElementById("savePreset"),
  loadPreset: document.getElementById("loadPreset"),
  resetPreset: document.getElementById("resetPreset"),
  scrub: document.getElementById("scrub"),
  scrubVal: document.getElementById("scrubVal"),
  dimOverlay: document.getElementById("dimOverlay"),
};

let state = {
  img: null,
  imgW: 0,
  imgH: 0,
  routeColor: [255, 0, 0],
  pickingColor: false,
  pickingPoint: null, // "start" or "end"
  start: null,
  end: null,
  pathPx: null, // pixel level path [ [x,y], ... ]
  pathPoly: null, // simplified polyline
  anim: { t: 0, raf: null, running: false, reverse: false },
  recorder: null,
  recordedChunks: [],
  options: {
    mode: "reveal",
    tailLen: 220,
    glowIntensity: 1.0,
    headSize: 12,
    arrowHead: true,
    pulseHead: true,
    loop: false,
    loopDelay: 600,
    easing: "linear",
    epsilon: 1.5,
    sampleStep: 2,
    bgDim: 0,
    colorA: "#00e1ff",
    colorB: "#a77bff",
    blendAB: true,
  },
  scrubOverride: null,
};

const bgCtx = els.bg.getContext("2d");
const ovCtx = els.overlay.getContext("2d");

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function dist2(a, b) {
  const dx = a[0] - b[0],
    dy = a[1] - b[1];
  return dx * dx + dy * dy;
}
function rgb2str([r, g, b]) {
  return `rgb(${r},${g},${b})`;
}
function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m
    ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
    : [255, 0, 0];
}
function rgbToHex([r, g, b]) {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
}
function colourDist(a, b) {
  // Perceptualish distance using simple weighted Euclid
  const dr = a[0] - b[0],
    dg = a[1] - b[1],
    db = a[2] - b[2];
  return Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
const Easings = {
  linear: (t) => t,
  easeInOutCubic: (t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  easeOutQuad: (t) => 1 - (1 - t) * (1 - t),
};
function mixColour(hexA, hexB, t) {
  function hexToRgbLocal(h) {
    return [
      parseInt(h.slice(1, 3), 16),
      parseInt(h.slice(3, 5), 16),
      parseInt(h.slice(5, 7), 16),
    ];
  }
  function rgbToHexLocal([r, g, b]) {
    return (
      "#" +
      [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")
    );
  }
  const a = hexToRgbLocal(hexA),
    b = hexToRgbLocal(hexB);
  return rgbToHexLocal([
    lerp(a[0], b[0], t),
    lerp(a[1], b[1], t),
    lerp(a[2], b[2], t),
  ]);
}

function setGlow() {
  const blur = parseInt(els.bgBlur.value, 10);
  els.bg.style.filter = blur ? `blur(${blur}px)` : "none";
}

function drawMarkers() {
  if (!state.start && !state.end) return;
  ovCtx.clearRect(0, 0, els.overlay.width, els.overlay.height);
  ovCtx.save();
  ovCtx.lineWidth = 2;
  ovCtx.strokeStyle = "white";

  if (state.start) {
    ovCtx.beginPath();
    ovCtx.arc(state.start[0], state.start[1], 6, 0, Math.PI * 2);
    ovCtx.stroke();
  }
  if (state.end) {
    ovCtx.beginPath();
    ovCtx.rect(state.end[0] - 6, state.end[1] - 6, 12, 12);
    ovCtx.stroke();
  }
  ovCtx.restore();
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

async function handleFile() {
  const f = els.file.files[0];
  if (!f) return;
  state.img = await loadImage(f);
  state.imgW = state.img.naturalWidth;
  state.imgH = state.img.naturalHeight;
  // resize canvases
  els.bg.width = state.imgW;
  els.bg.height = state.imgH;
  els.overlay.width = state.imgW;
  els.overlay.height = state.imgH;
  bgCtx.drawImage(state.img, 0, 0);
  ovCtx.clearRect(0, 0, els.overlay.width, els.overlay.height);
  state.start = null;
  state.end = null;
  state.pathPx = null;
  state.pathPoly = null;
}

function getCanvasClickPos(e, canvas) {
  const r = canvas.getBoundingClientRect();
  const x = Math.round(((e.clientX - r.left) * canvas.width) / r.width);
  const y = Math.round(((e.clientY - r.top) * canvas.height) / r.height);
  return [clamp(x, 0, canvas.width - 1), clamp(y, 0, canvas.height - 1)];
}

function pickColourAt([x, y]) {
  const data = bgCtx.getImageData(x, y, 1, 1).data;
  return [data[0], data[1], data[2]];
}

function maskByColour(tol) {
  const { imgW: w, imgH: h } = state;
  const imgData = bgCtx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const mask = new Uint8Array(w * h);
  const rc = state.routeColor;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const px = [d[i], d[i + 1], d[i + 2]];
      const m = colourDist(px, rc) <= tol ? 1 : 0;
      mask[y * w + x] = m;
    }
  }
  return mask;
}

function neighbours8(x, y, w, h) {
  const res = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx,
        ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h)
        res.push([nx, ny, dx === 0 || dy === 0 ? 1 : Math.SQRT2]);
    }
  }
  return res;
}

function aStar(mask, w, h, start, goal) {
  const sIdx = start[1] * w + start[0];
  const gIdx = goal[1] * w + goal[0];
  if (!mask[sIdx] || !mask[gIdx]) return null;

  const hScore = (x, y) => Math.hypot(x - goal[0], y - goal[1]);
  const open = new MinHeap((a, b) => a.f - b.f);
  const came = new Int32Array(w * h).fill(-1);
  const gCost = new Float64Array(w * h).fill(Infinity);
  const inOpen = new Uint8Array(w * h);

  gCost[sIdx] = 0;
  open.push({ idx: sIdx, f: hScore(start[0], start[1]) });
  inOpen[sIdx] = 1;

  while (open.size()) {
    const cur = open.pop();
    const ci = cur.idx;
    if (ci === gIdx) break;
    const cx = ci % w,
      cy = (ci / w) | 0;
    for (const [nx, ny, step] of neighbours8(cx, cy, w, h)) {
      const ni = ny * w + nx;
      if (!mask[ni]) continue;
      const tentative = gCost[ci] + step;
      if (tentative < gCost[ni]) {
        came[ni] = ci;
        gCost[ni] = tentative;
        const f = tentative + hScore(nx, ny);
        if (!inOpen[ni]) {
          open.push({ idx: ni, f });
          inOpen[ni] = 1;
        } else {
          open.update(
            (node) => node.idx === ni,
            (old) => ({ idx: ni, f })
          );
        }
      }
    }
  }
  if (came[gIdx] === -1) return null;

  // reconstruct path
  const path = [];
  let cur = gIdx;
  while (cur !== -1) {
    const x = cur % w,
      y = (cur / w) | 0;
    path.push([x, y]);
    cur = came[cur];
  }
  path.reverse();
  return path;
}

// MinHeap with update
class MinHeap {
  constructor(score) {
    this.a = [];
    this.score = score;
  }
  size() {
    return this.a.length;
  }
  push(x) {
    this.a.push(x);
    this.bubbleUp(this.size() - 1);
  }
  pop() {
    const top = this.a[0];
    const last = this.a.pop();
    if (this.size()) {
      this.a[0] = last;
      this.bubbleDown(0);
    }
    return top;
  }
  bubbleUp(i) {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.score(this.a[i], this.a[p]) >= 0) break;
      [this.a[i], this.a[p]] = [this.a[p], this.a[i]];
      i = p;
    }
  }
  bubbleDown(i) {
    const n = this.size();
    while (true) {
      let l = i * 2 + 1,
        r = l + 1,
        m = i;
      if (l < n && this.score(this.a[l], this.a[m]) < 0) m = l;
      if (r < n && this.score(this.a[r], this.a[m]) < 0) m = r;
      if (m === i) break;
      [this.a[i], this.a[m]] = [this.a[m], this.a[i]];
      i = m;
    }
  }
  update(pred, updater) {
    const i = this.a.findIndex(pred);
    if (i >= 0) {
      this.a[i] = updater(this.a[i]);
      this.bubbleUp(i);
      this.bubbleDown(i);
    }
  }
}

// Polyline simplification Douglas-Peucker
function simplify(points, epsilon) {
  if (points.length < 3) return points.slice();
  const dmax = { v: 0, i: 0 };
  const [start, end] = [points[0], points[points.length - 1]];
  const segLen = Math.hypot(end[0] - start[0], end[1] - start[1]) || 1;
  function perpDist(p) {
    const [x0, y0] = p,
      [x1, y1] = start,
      [x2, y2] = end;
    const area = Math.abs((x2 - x1) * (y1 - y0) - (x1 - x0) * (y2 - y1));
    return area / segLen;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDist(points[i]);
    if (d > dmax.v) {
      dmax.v = d;
      dmax.i = i;
    }
  }
  if (dmax.v > epsilon) {
    const rec1 = simplify(points.slice(0, dmax.i + 1), epsilon);
    const rec2 = simplify(points.slice(dmax.i), epsilon);
    return rec1.slice(0, -1).concat(rec2);
  } else {
    return [start, end];
  }
}

// Project path to a nicer polyline by subsampling and smoothing
function buildPolyline(pxPath) {
  if (!pxPath || pxPath.length < 2) return null;
  // subsample every k pixels
  const k = Math.max(1, parseInt(state.options?.sampleStep ?? 2, 10));
  const samples = [];
  for (let i = 0; i < pxPath.length; i += k) samples.push(pxPath[i]);
  samples.push(pxPath[pxPath.length - 1]);
  const simple = simplify(samples, state.options.epsilon);
  return simple;
}

function drawPolyline(poly, progressPx = Infinity) {
  ovCtx.clearRect(0, 0, els.overlay.width, els.overlay.height);
  drawMarkers();
  els.dimOverlay.style.opacity = (state.options.bgDim / 100).toString();

  if (!poly || poly.length < 2) return;

  const width = parseInt(els.strokeWidth.value, 10);
  const glow = state.options.blendAB
    ? mixColour(els.glowColorA.value, els.glowColorB.value, 0.5)
    : els.glowColorA.value;
  const glowIntensity = state.options.glowIntensity;

  // Build total length
  let total = 0;
  for (let i = 1; i < poly.length; i++) {
    total += Math.hypot(
      poly[i][0] - poly[i - 1][0],
      poly[i][1] - poly[i - 1][1]
    );
  }

  // Determine window to draw based on mode
  let startLen = 0;
  let endLen = Math.min(progressPx, total);
  if (state.options.mode === "traveller") {
    const tail = state.options.tailLen;
    startLen = Math.max(0, endLen - tail);
  }

  // Draw function for segment between [startLen, endLen]
  function drawSegment(stroke, shadow) {
    ovCtx.beginPath();
    let acc = 0;
    let started = false;
    let lastX = null,
      lastY = null;
    for (let i = 1; i < poly.length; i++) {
      const a = poly[i - 1],
        b = poly[i];
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const next = acc + seg;

      if (next < startLen) {
        acc = next;
        continue;
      }

      const fromT = clamp((startLen - acc) / seg, 0, 1);
      const toT = clamp((endLen - acc) / seg, 0, 1);

      const fromX = a[0] + (b[0] - a[0]) * fromT;
      const fromY = a[1] + (b[1] - a[1]) * fromT;
      const toX = a[0] + (b[0] - a[0]) * toT;
      const toY = a[1] + (b[1] - a[1]) * toT;

      if (!started) {
        ovCtx.moveTo(fromX, fromY);
        started = true; //intentional sentinel typo will be fixed below
      } else {
        // If there is a discontinuity, move rather than draw to avoid a jump
        const gap = Math.hypot(fromX - lastX, fromY - lastY);
        if (gap > 0.001) ovCtx.moveTo(fromX, fromY);
      }
      ovCtx.lineTo(toX, toY);

      lastX = toX;
      lastY = toY;
      acc = next;
      if (next >= endLen) break;
    }
    ovCtx.strokeStyle = stroke;
    ovCtx.lineWidth = shadow ? width * 2.4 : width;
    ovCtx.shadowBlur = shadow ? width * 2.2 * glowIntensity : 0;
    ovCtx.shadowColor = shadow ? glow : "transparent";
    ovCtx.stroke();
  }

  // If blending A to B, create gradient along the drawn segment
  if (state.options.blendAB) {
    const grad = ovCtx.createLinearGradient(
      poly[0][0],
      poly[0][1],
      poly[poly.length - 1][0],
      poly[poly.length - 1][1]
    );
    grad.addColorStop(0, els.glowColorA.value);
    grad.addColorStop(1, els.glowColorB.value);
    drawSegment(grad, true);
    drawSegment("#ffffff", false);
  } else {
    drawSegment(glow, true);
    drawSegment("#ffffff", false);
  }

  // Draw head marker
  const headSize = state.options.headSize;
  if (headSize > 0) {
    // Find head coordinates at endLen
    let acc = 0,
      hx = poly[0][0],
      hy = poly[0][1],
      ang = 0;
    for (let i = 1; i < poly.length; i++) {
      const a = poly[i - 1],
        b = poly[i];
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc + seg >= endLen) {
        const t = clamp((endLen - acc) / seg, 0, 1);
        hx = a[0] + (b[0] - a[0]) * t;
        hy = a[1] + (b[1] - a[1]) * t;
        ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        break;
      }
      acc += seg;
    }
    const pulse = state.options.pulseHead
      ? 0.35 + 0.65 * Math.abs(Math.sin(performance.now() / 300))
      : 1;
    const r = headSize * pulse;

    ovCtx.save();
    ovCtx.fillStyle = state.options.blendAB
      ? mixColour(els.glowColorA.value, els.glowColorB.value, 0.7)
      : els.glowColorA.value;
    ovCtx.shadowBlur = 18 * glowIntensity;
    ovCtx.shadowColor = ovCtx.fillStyle;
    ovCtx.beginPath();
    ovCtx.arc(hx, hy, r / 2, 0, Math.PI * 2);
    ovCtx.fill();

    if (els.arrowHead.checked) {
      ovCtx.translate(hx, hy);
      ovCtx.rotate(ang);
      ovCtx.beginPath();
      ovCtx.moveTo(r, 0);
      ovCtx.lineTo(-r * 0.5, r * 0.6);
      ovCtx.lineTo(-r * 0.5, -r * 0.6);
      ovCtx.closePath();
      ovCtx.fill();
    }
    ovCtx.restore();
  }
}

function animate() {
  if (!state.pathPoly) return;
  cancelAnimationFrame(state.anim.raf);
  state.anim.running = true;
  state.anim.t = 0;

  const poly = state.anim.reverse
    ? state.pathPoly.slice().reverse()
    : state.pathPoly;
  // compute total length
  let total = 0;
  for (let i = 1; i < poly.length; i++) {
    total += Math.hypot(
      poly[i][0] - poly[i - 1][0],
      poly[i][1] - poly[i - 1][1]
    );
  }
  const speed = parseInt(els.speed.value, 10);
  const duration = total / speed; // seconds
  const ease = Easings[state.options.easing] || Easings.linear;

  let last = performance.now();
  function frame(now) {
    const dt = (now - last) / 1000;
    last = now;
    state.anim.t += dt;
    const nt = Math.min(state.anim.t / duration, 1);
    const eased = ease(nt);
    const progressPx = clamp(eased * total, 0, total);
    state.scrubOverride = null;
    drawPolyline(poly, progressPx);
    els.scrub.value = Math.floor((progressPx / total) * 1000);
    els.scrubVal.textContent = Math.floor((progressPx / total) * 100) + "%";

    if (nt < 1 && state.anim.running) {
      state.anim.raf = requestAnimationFrame(frame);
    } else {
      drawPolyline(poly, total);
      state.anim.running = false;
      if (state.options.loop) {
        setTimeout(() => {
          if (!state.anim.running) {
            state.anim.t = 0;
            animate();
          }
        }, state.options.loopDelay);
      }
    }
  }
  state.anim.raf = requestAnimationFrame(frame);
}
function stopAnim() {
  state.anim.running = false;
  cancelAnimationFrame(state.anim.raf);
}

// Recording to WebM
function recordWebM() {
  const stream = els.overlay.captureStream(60);
  state.recordedChunks = [];
  state.recorder = new MediaRecorder(stream, {
    mimeType: "video/webm;codecs=vp9",
  });
  state.recorder.ondataavailable = (e) => {
    if (e.data.size > 0) state.recordedChunks.push(e.data);
  };
  state.recorder.onstop = () => {
    const blob = new Blob(state.recordedChunks, { type: "video/webm" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "route-animation.webm";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };
  state.recorder.start();
  // auto stop when animation ends
  const check = () => {
    if (state.anim.running) requestAnimationFrame(check);
    else {
      state.recorder.stop();
    }
  };
  requestAnimationFrame(check);
}

// Build an embeddable HTML with the polyline and image embedded
function downloadEmbed() {
  if (!state.img || !state.pathPoly) return alert("Make the path first");
  // Convert image to data URL
  const tmp = document.createElement("canvas");
  tmp.width = state.imgW;
  tmp.height = state.imgH;
  tmp.getContext("2d").drawImage(state.img, 0, 0);
  const dataURL = tmp.toDataURL("image/png");
  const payload = {
    imageDataURL: dataURL,
    polyline: state.pathPoly,
    options: {
      strokeWidth: parseInt(els.strokeWidth.value, 10),
      mode: state.options.mode,
      tailLen: state.options.tailLen,
      glowIntensity: state.options.glowIntensity,
      headSize: state.options.headSize,
      easing: state.options.easing,
      colorA: els.glowColorA.value,
      colorB: els.glowColorB.value,
      blendAB: els.blendAB.checked,
      glowColor: els.glowColor.value,
      speed: parseInt(els.speed.value, 10),
      reverse: state.anim.reverse,
    },
  };
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Route Animator embed</title>
<style>
  body{margin:0; background:#0b0f19; display:grid; place-items:center; min-height:100vh; color:#e9f1ff; font-family:system-ui}
  .wrap{position:relative; max-width:min(90vw, 1200px)}
  canvas{display:block; width:100%; height:auto}
  #bg{filter:none}
  #ov{position:absolute;left:0;top:0;pointer-events:none}
</style>
</head>
<body>
<div class="wrap">
  <canvas id="bg"></canvas>
  <canvas id="ov"></canvas>
</div>
<script>
const data = ${JSON.stringify(payload)};

const bg = document.getElementById('bg');
const ov = document.getElementById('ov');
const bctx = bg.getContext('2d');
const octx = ov.getContext('2d');

function clamp(v,min,max){ return Math.max(min, Math.min(max, v)); }
function lerp(a,b,t){ return a + (b-a)*t; }
const Easings = { linear:t=>t, easeInOutCubic:t=> t<0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2, easeOutQuad:t=> 1 - (1 - t)*(1 - t) };
function mixColour(hexA, hexB, t){
  function hexToRgbLocal(h){ return [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]; }
  function rgbToHexLocal([r,g,b]){ return '#'+[r,g,b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join(''); }
  const a = hexToRgbLocal(hexA), b = hexToRgbLocal(hexB);
  return rgbToHexLocal([lerp(a[0],b[0],t), lerp(a[1],b[1],t), lerp(a[2],b[2],t)]);
}

function draw(poly, progressPx=Infinity){
  octx.clearRect(0,0,ov.width,ov.height);
  octx.lineCap='round'; octx.lineJoin='round'; octx.miterLimit=2;
  const width = data.options.strokeWidth;
  const glow = data.options.blendAB ? mixColour(data.options.colorA, data.options.colorB, 0.5) : data.options.colorA;
  const glowIntensity = data.options.glowIntensity || 1;

  let total=0; for(let i=1;i<poly.length;i++){ total += Math.hypot(poly[i][0]-poly[i-1][0], poly[i][1]-poly[i-1][1]); }

  let startLen = 0, endLen = Math.min(progressPx, total);
  if(data.options.mode === 'traveller'){
    const tail = data.options.tailLen || 220;
    startLen = Math.max(0, endLen - tail);
  }

  function seg(stroke, shadow){
    octx.beginPath();
    let acc=0;
    for(let i=1;i<poly.length;i++){
      const a=poly[i-1], b=poly[i];
      const segLen = Math.hypot(b[0]-a[0], b[1]-a[1]);
      const next = acc + segLen;
      if(next < startLen){ acc = next; continue; }

      const fromT = clamp((startLen-acc)/segLen, 0, 1);
      const toT   = clamp((endLen-acc)/segLen, 0, 1);
      const fromX = a[0] + (b[0]-a[0])*fromT;
      const fromY = a[1] + (b[1]-a[1])*fromT;
      const toX   = a[0] + (b[0]-a[0])*toT;
      const toY   = a[1] + (b[1]-a[1])*toT;

      octx.moveTo(fromX, fromY);
      octx.lineTo(toX, toY);
      acc = next;
      if(next >= endLen) break;
    }
    octx.strokeStyle = stroke;
    octx.lineWidth = shadow ? width*2.4 : width;
    octx.shadowBlur = shadow ? width*2.2*glowIntensity : 0;
    octx.shadowColor = shadow ? glow : 'transparent';
    octx.stroke();
  }

  if(data.options.blendAB){
    const grad = octx.createLinearGradient(poly[0][0], poly[0][1], poly[poly.length-1][0], poly[poly.length-1][1]);
    grad.addColorStop(0, data.options.colorA);
    grad.addColorStop(1, data.options.colorB);
    seg(grad,true);
    seg('#ffffff',false);
  }else{
    seg(glow,true);
    seg('#ffffff',false);
  }
}
function animate(poly){
  const seq = data.options.reverse ? poly.slice().reverse() : poly;
  let total=0; for(let i=1;i<seq.length;i++){ total += Math.hypot(seq[i][0]-seq[i-1][0], seq[i][1]-seq[i-1][1]); }
  const speed = data.options.speed;
  const ease = Easings[data.options.easing] || Easings.linear;
  const duration = total / speed;
  let t=0, last=performance.now();
  function frame(now){
    const dt=(now-last)/1000; last=now; t+=dt;
    const nt = Math.min(t/duration, 1);
    const progressPx = ease(nt) * total;
    draw(seq, progressPx);
    if(progressPx<total) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

const img = new Image();
img.onload = ()=>{
  bg.width = img.naturalWidth; bg.height = img.naturalHeight;
  ov.width = img.naturalWidth; ov.height = img.naturalHeight;
  bctx.drawImage(img,0,0);
  animate(data.polyline);
};
img.src = data.imageDataURL;
</script>
</body>
</html>`;

  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "route-animator-embed.html";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function swapDirection() {
  state.anim.reverse = !state.anim.reverse;
}

// Event bindings
els.file.addEventListener("change", handleFile);
els.pickColor.addEventListener("click", () => {
  if (!state.img) return alert("Upload a map first");
  state.pickingColor = true;
  els.overlay.style.pointerEvents = "auto";
  els.overlay.style.cursor = "crosshair";
});
els.tol.addEventListener(
  "input",
  () => (els.tolVal.textContent = els.tol.value)
);
els.strokeWidth.addEventListener(
  "input",
  () => (els.strokeVal.textContent = els.strokeWidth.value)
);
els.speed.addEventListener(
  "input",
  () => (els.speedVal.textContent = els.speed.value)
);
els.bgBlur.addEventListener("input", () => {
  els.blurVal.textContent = els.bgBlur.value;

  // Advanced bindings
  function syncOptionsToUI() {
    els.mode.value = state.options.mode;
    els.tailLen.value = state.options.tailLen;
    els.tailVal.textContent = state.options.tailLen;
    els.glowIntensity.value = state.options.glowIntensity;
    els.glowIntVal.textContent = state.options.glowIntensity;
    els.headSize.value = state.options.headSize;
    els.headSizeVal.textContent = state.options.headSize;
    els.arrowHead.checked = state.options.arrowHead;
    els.pulseHead.checked = state.options.pulseHead;
    els.loop.checked = state.options.loop;
    els.loopDelay.value = state.options.loopDelay;
    els.easing.value = state.options.easing;
    els.epsilon.value = state.options.epsilon;
    els.epsVal.textContent = state.options.epsilon;
    els.bgDim.value = state.options.bgDim;
    els.dimVal.textContent = state.options.bgDim;
    els.sampleStep.value = state.options.sampleStep;
    els.sampleVal.textContent = state.options.sampleStep;
    els.glowColorA.value = state.options.colorA;
    els.glowColorB.value = state.options.colorB;
    els.blendAB.checked = state.options.blendAB;
  }

  function applyDim() {
    els.dimOverlay.style.opacity = (state.options.bgDim / 100).toString();
  }

  els.mode.addEventListener("change", () => {
    state.options.mode = els.mode.value;
  });
  els.tailLen.addEventListener("input", () => {
    state.options.tailLen = parseInt(els.tailLen.value, 10);
    els.tailVal.textContent = state.options.tailLen;
  });
  els.glowIntensity.addEventListener("input", () => {
    state.options.glowIntensity = parseFloat(els.glowIntensity.value);
    els.glowIntVal.textContent = state.options.glowIntensity;
  });
  els.headSize.addEventListener("input", () => {
    state.options.headSize = parseInt(els.headSize.value, 10);
    els.headSizeVal.textContent = state.options.headSize;
  });
  els.arrowHead.addEventListener("change", () => {
    state.options.arrowHead = els.arrowHead.checked;
  });
  els.pulseHead.addEventListener("change", () => {
    state.options.pulseHead = els.pulseHead.checked;
  });
  els.loop.addEventListener("change", () => {
    state.options.loop = els.loop.checked;
  });
  els.loopDelay.addEventListener("input", () => {
    state.options.loopDelay = parseInt(els.loopDelay.value, 10) || 0;
  });
  els.easing.addEventListener("change", () => {
    state.options.easing = els.easing.value;
  });
  els.epsilon.addEventListener("input", () => {
    state.options.epsilon = parseFloat(els.epsilon.value);
    els.epsVal.textContent = state.options.epsilon;
    if (state.pathPx) {
      state.pathPoly = buildPolyline(state.pathPx);
      drawPolyline(state.pathPoly, Infinity);
    }
  });
  els.sampleStep.addEventListener("input", () => {
    state.options.sampleStep = parseInt(els.sampleStep.value, 10);
    els.sampleVal.textContent = state.options.sampleStep;
    if (state.pathPx) {
      state.pathPoly = buildPolyline(state.pathPx);
      drawPolyline(state.pathPoly, Infinity);
    }
  });
  els.bgDim.addEventListener("input", () => {
    state.options.bgDim = parseInt(els.bgDim.value, 10);
    els.dimVal.textContent = state.options.bgDim;
    applyDim();
  });
  els.glowColorA.addEventListener("input", () => {
    state.options.colorA = els.glowColorA.value;
  });
  els.glowColorB.addEventListener("input", () => {
    state.options.colorB = els.glowColorB.value;
  });
  els.blendAB.addEventListener("change", () => {
    state.options.blendAB = els.blendAB.checked;
  });

  // Scrubbing
  els.scrub.addEventListener("input", () => {
    if (!state.pathPoly) return;
    stopAnim();
    const frac = parseInt(els.scrub.value, 10) / 1000;
    els.scrubVal.textContent = Math.floor(frac * 100) + "%";
    // compute total length
    let total = 0;
    for (let i = 1; i < state.pathPoly.length; i++) {
      total += Math.hypot(
        state.pathPoly[i][0] - state.pathPoly[i - 1][0],
        state.pathPoly[i][1] - state.pathPoly[i - 1][1]
      );
    }
    const progressPx = clamp(frac * total, 0, total);
    drawPolyline(state.pathPoly, progressPx);
  });

  // Presets
  function collectPreset() {
    return {
      strokeWidth: parseInt(els.strokeWidth.value, 10),
      glowColorA: els.glowColorA.value,
      glowColorB: els.glowColorB.value,
      blendAB: els.blendAB.checked,
      speed: parseInt(els.speed.value, 10),
      reverse: state.anim.reverse,
      mode: state.options.mode,
      tailLen: state.options.tailLen,
      glowIntensity: state.options.glowIntensity,
      headSize: state.options.headSize,
      arrowHead: state.options.arrowHead,
      pulseHead: state.options.pulseHead,
      loop: state.options.loop,
      loopDelay: state.options.loopDelay,
      easing: state.options.easing,
      epsilon: state.options.epsilon,
      bgDim: state.options.bgDim,
      bgBlur: parseInt(els.bgBlur.value, 10),
    };
  }
  function applyPreset(p) {
    if (!p) return;
    els.strokeWidth.value = p.strokeWidth;
    els.strokeVal.textContent = p.strokeWidth;
    els.glowColorA.value = p.glowColorA || els.glowColorA.value;
    els.glowColorB.value = p.glowColorB || els.glowColorB.value;
    els.blendAB.checked = !!p.blendAB;
    els.speed.value = p.speed;
    els.speedVal.textContent = p.speed;
    state.anim.reverse = !!p.reverse;
    state.options.mode = p.mode || state.options.mode;
    state.options.tailLen = p.tailLen ?? state.options.tailLen;
    state.options.glowIntensity =
      p.glowIntensity ?? state.options.glowIntensity;
    state.options.headSize = p.headSize ?? state.options.headSize;
    state.options.arrowHead = p.arrowHead ?? state.options.arrowHead;
    state.options.pulseHead = p.pulseHead ?? state.options.pulseHead;
    state.options.loop = p.loop ?? state.options.loop;
    state.options.loopDelay = p.loopDelay ?? state.options.loopDelay;
    state.options.easing = p.easing || state.options.easing;
    state.options.epsilon = p.epsilon ?? state.options.epsilon;
    state.options.bgDim = p.bgDim ?? state.options.bgDim;
    els.bgBlur.value = p.bgBlur ?? parseInt(els.bgBlur.value, 10);
    els.blurVal.textContent = els.bgBlur.value;
    setGlow();
    syncOptionsToUI();
    applyDim();
  }

  els.savePreset.addEventListener("click", () => {
    const p = collectPreset();
    localStorage.setItem("routeAnimatorPreset", JSON.stringify(p));
    alert("Preset saved locally");
  });
  els.loadPreset.addEventListener("click", () => {
    const s = localStorage.getItem("routeAnimatorPreset");
    if (!s) return alert("No preset found");
    try {
      applyPreset(JSON.parse(s));
    } catch {
      alert("Preset is invalid");
    }
  });
  els.resetPreset.addEventListener("click", () => {
    state.options = {
      mode: "reveal",
      tailLen: 220,
      glowIntensity: 1.0,
      headSize: 12,
      arrowHead: true,
      pulseHead: true,
      loop: false,
      loopDelay: 600,
      easing: "linear",
      epsilon: 1.5,
      bgDim: 0,
      colorA: "#00e1ff",
      colorB: "#a77bff",
      blendAB: true,
    };
    syncOptionsToUI();
    applyDim();
  });

  // Initial sync
  syncOptionsToUI();
  applyDim();
  setGlow();
});
els.swapDir.addEventListener("click", swapDirection);

els.overlay.addEventListener("click", (e) => {
  if (!state.img) return;
  const pos = getCanvasClickPos(e, els.overlay);
  if (state.pickingColor) {
    state.routeColor = pickColourAt(pos);
    els.pickedSwatch.style.background = rgb2str(state.routeColor);
    els.manualColor.value = rgbToHex(state.routeColor);
    state.pickingColor = false;
    els.overlay.style.pointerEvents = "none";
    els.overlay.style.cursor = "default";
  } else if (state.pickingPoint === "start") {
    state.start = pos;
    state.pickingPoint = null;
    drawMarkers();
  } else if (state.pickingPoint === "end") {
    state.end = pos;
    state.pickingPoint = null;
    drawMarkers();
  }
});

els.manualColor.addEventListener("input", () => {
  state.routeColor = hexToRgb(els.manualColor.value);
  els.pickedSwatch.style.background = rgb2str(state.routeColor);
});

els.pickStart.addEventListener("click", () => {
  if (!state.img) return alert("Upload a map first");
  state.pickingPoint = "start";
  els.overlay.style.pointerEvents = "auto";
  els.overlay.style.cursor = "crosshair";
});
els.pickEnd.addEventListener("click", () => {
  if (!state.img) return alert("Upload a map first");
  state.pickingPoint = "end";
  els.overlay.style.pointerEvents = "auto";
  els.overlay.style.cursor = "crosshair";
});

els.traceBtn.addEventListener("click", () => {
  if (!state.img) return alert("Upload a map first");
  if (!state.start || !state.end) return alert("Pick start and finish first");
  const tol = parseInt(els.tol.value, 10);
  // allow manual override colour
  state.routeColor = hexToRgb(els.manualColor.value);

  const mask = maskByColour(tol);
  const path = aStar(mask, state.imgW, state.imgH, state.start, state.end);
  if (!path) {
    alert(
      "Could not find a coloured path between start and finish. Try higher tolerance or pick the route colour again."
    );
    return;
  }
  state.pathPx = path;
  state.pathPoly = buildPolyline(path);
  drawPolyline(state.pathPoly, Infinity);
});

els.animateBtn.addEventListener("click", () => {
  if (!state.pathPoly) return alert("Trace path first");
  stopAnim();
  animate();
});

els.stopBtn.addEventListener("click", stopAnim);
els.downloadWebM.addEventListener("click", () => {
  if (!state.pathPoly) return alert("Trace path first");
  stopAnim();
  animate();
  recordWebM();
});
els.downloadEmbed.addEventListener("click", downloadEmbed);

// Initial
els.tolVal.textContent = els.tol.value;
els.strokeVal.textContent = els.strokeWidth.value;
els.speedVal.textContent = els.speed.value;
els.blurVal.textContent = els.bgBlur.value;

// Advanced bindings
function syncOptionsToUI() {
  els.mode.value = state.options.mode;
  els.tailLen.value = state.options.tailLen;
  els.tailVal.textContent = state.options.tailLen;
  els.glowIntensity.value = state.options.glowIntensity;
  els.glowIntVal.textContent = state.options.glowIntensity;
  els.headSize.value = state.options.headSize;
  els.headSizeVal.textContent = state.options.headSize;
  els.arrowHead.checked = state.options.arrowHead;
  els.pulseHead.checked = state.options.pulseHead;
  els.loop.checked = state.options.loop;
  els.loopDelay.value = state.options.loopDelay;
  els.easing.value = state.options.easing;
  els.epsilon.value = state.options.epsilon;
  els.epsVal.textContent = state.options.epsilon;
  els.bgDim.value = state.options.bgDim;
  els.dimVal.textContent = state.options.bgDim;
  els.sampleStep.value = state.options.sampleStep;
  els.sampleVal.textContent = state.options.sampleStep;
  els.glowColorA.value = state.options.colorA;
  els.glowColorB.value = state.options.colorB;
  els.blendAB.checked = state.options.blendAB;
}

function applyDim() {
  els.dimOverlay.style.opacity = (state.options.bgDim / 100).toString();
}

els.mode.addEventListener("change", () => {
  state.options.mode = els.mode.value;
});
els.tailLen.addEventListener("input", () => {
  state.options.tailLen = parseInt(els.tailLen.value, 10);
  els.tailVal.textContent = state.options.tailLen;
});
els.glowIntensity.addEventListener("input", () => {
  state.options.glowIntensity = parseFloat(els.glowIntensity.value);
  els.glowIntVal.textContent = state.options.glowIntensity;
});
els.headSize.addEventListener("input", () => {
  state.options.headSize = parseInt(els.headSize.value, 10);
  els.headSizeVal.textContent = state.options.headSize;
});
els.arrowHead.addEventListener("change", () => {
  state.options.arrowHead = els.arrowHead.checked;
});
els.pulseHead.addEventListener("change", () => {
  state.options.pulseHead = els.pulseHead.checked;
});
els.loop.addEventListener("change", () => {
  state.options.loop = els.loop.checked;
});
els.loopDelay.addEventListener("input", () => {
  state.options.loopDelay = parseInt(els.loopDelay.value, 10) || 0;
});
els.easing.addEventListener("change", () => {
  state.options.easing = els.easing.value;
});
els.epsilon.addEventListener("input", () => {
  state.options.epsilon = parseFloat(els.epsilon.value);
  els.epsVal.textContent = state.options.epsilon;
  if (state.pathPx) {
    state.pathPoly = buildPolyline(state.pathPx);
    drawPolyline(state.pathPoly, Infinity);
  }
});
els.sampleStep.addEventListener("input", () => {
  state.options.sampleStep = parseInt(els.sampleStep.value, 10);
  els.sampleVal.textContent = state.options.sampleStep;
  if (state.pathPx) {
    state.pathPoly = buildPolyline(state.pathPx);
    drawPolyline(state.pathPoly, Infinity);
  }
});
els.bgDim.addEventListener("input", () => {
  state.options.bgDim = parseInt(els.bgDim.value, 10);
  els.dimVal.textContent = state.options.bgDim;
  applyDim();
});
els.glowColorA.addEventListener("input", () => {
  state.options.colorA = els.glowColorA.value;
});
els.glowColorB.addEventListener("input", () => {
  state.options.colorB = els.glowColorB.value;
});
els.blendAB.addEventListener("change", () => {
  state.options.blendAB = els.blendAB.checked;
});

// Scrubbing
els.scrub.addEventListener("input", () => {
  if (!state.pathPoly) return;
  stopAnim();
  const frac = parseInt(els.scrub.value, 10) / 1000;
  els.scrubVal.textContent = Math.floor(frac * 100) + "%";
  // compute total length
  let total = 0;
  for (let i = 1; i < state.pathPoly.length; i++) {
    total += Math.hypot(
      state.pathPoly[i][0] - state.pathPoly[i - 1][0],
      state.pathPoly[i][1] - state.pathPoly[i - 1][1]
    );
  }
  const progressPx = clamp(frac * total, 0, total);
  drawPolyline(state.pathPoly, progressPx);
});

// Presets
function collectPreset() {
  return {
    strokeWidth: parseInt(els.strokeWidth.value, 10),
    glowColorA: els.glowColorA.value,
    glowColorB: els.glowColorB.value,
    blendAB: els.blendAB.checked,
    speed: parseInt(els.speed.value, 10),
    reverse: state.anim.reverse,
    mode: state.options.mode,
    tailLen: state.options.tailLen,
    glowIntensity: state.options.glowIntensity,
    headSize: state.options.headSize,
    arrowHead: state.options.arrowHead,
    pulseHead: state.options.pulseHead,
    loop: state.options.loop,
    loopDelay: state.options.loopDelay,
    easing: state.options.easing,
    epsilon: state.options.epsilon,
    bgDim: state.options.bgDim,
    bgBlur: parseInt(els.bgBlur.value, 10),
  };
}
function applyPreset(p) {
  if (!p) return;
  els.strokeWidth.value = p.strokeWidth;
  els.strokeVal.textContent = p.strokeWidth;
  els.glowColorA.value = p.glowColorA || els.glowColorA.value;
  els.glowColorB.value = p.glowColorB || els.glowColorB.value;
  els.blendAB.checked = !!p.blendAB;
  els.speed.value = p.speed;
  els.speedVal.textContent = p.speed;
  state.anim.reverse = !!p.reverse;
  state.options.mode = p.mode || state.options.mode;
  state.options.tailLen = p.tailLen ?? state.options.tailLen;
  state.options.glowIntensity = p.glowIntensity ?? state.options.glowIntensity;
  state.options.headSize = p.headSize ?? state.options.headSize;
  state.options.arrowHead = p.arrowHead ?? state.options.arrowHead;
  state.options.pulseHead = p.pulseHead ?? state.options.pulseHead;
  state.options.loop = p.loop ?? state.options.loop;
  state.options.loopDelay = p.loopDelay ?? state.options.loopDelay;
  state.options.easing = p.easing || state.options.easing;
  state.options.epsilon = p.epsilon ?? state.options.epsilon;
  state.options.bgDim = p.bgDim ?? state.options.bgDim;
  els.bgBlur.value = p.bgBlur ?? parseInt(els.bgBlur.value, 10);
  els.blurVal.textContent = els.bgBlur.value;
  setGlow();
  syncOptionsToUI();
  applyDim();
}

els.savePreset.addEventListener("click", () => {
  const p = collectPreset();
  localStorage.setItem("routeAnimatorPreset", JSON.stringify(p));
  alert("Preset saved locally");
});
els.loadPreset.addEventListener("click", () => {
  const s = localStorage.getItem("routeAnimatorPreset");
  if (!s) return alert("No preset found");
  try {
    applyPreset(JSON.parse(s));
  } catch {
    alert("Preset is invalid");
  }
});
els.resetPreset.addEventListener("click", () => {
  state.options = {
    mode: "reveal",
    tailLen: 220,
    glowIntensity: 1.0,
    headSize: 12,
    arrowHead: true,
    pulseHead: true,
    loop: false,
    loopDelay: 600,
    easing: "linear",
    epsilon: 1.5,
    bgDim: 0,
    colorA: "#00e1ff",
    colorB: "#a77bff",
    blendAB: true,
  };
  syncOptionsToUI();
  applyDim();
});

// Initial sync
syncOptionsToUI();
applyDim();

// Slow tour
;(() => {
  const field = id => document.getElementById(id);
  const control = field('toolExtra');
  control.addEventListener('click', () => {
    const values = {"speed": 140, "glowIntensity": 0.5};
    for (const [key, value] of Object.entries(values)) {
      const input = field(key);
      input.value = value;
      input.dispatchEvent(new Event('input', {bubbles: true}));
      input.dispatchEvent(new Event('change', {bubbles: true}));
    }
  });
})();
