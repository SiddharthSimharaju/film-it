'use strict';
// Film look contact sheet: one photo, nine tiles (the original plus eight film looks), all rendered on the GPU in the browser.
// The colour maths is the same lookup-table shader the editor uses (index.html, "Filter engine"), so a look here matches the look there.
// Nothing is uploaded. The photo is shrunk to MAXSIDE pixels on its long side, which is why the saved sheet is a preview and not a full-size export.

const LOOKS = [
  { name: 'Original', lut: null },
  { name: 'Portra 400', lut: 'portra-400' },
  { name: 'Velvia 50', lut: 'velvia-50' },
  { name: 'Kodachrome 64', lut: 'kodachrome-64' },
  { name: 'Ektar 100', lut: 'ektar-100' },
  { name: 'Provia 100F', lut: 'provia-100f' },
  { name: 'Superia 400', lut: 'superia-400' },
  { name: 'Tri-X 400', lut: 'tri-x-400' },
  { name: 'Polaroid 690', lut: 'polaroid-690' },
];
const LUT_VER = '1';          // same value as LUT_VER in index.html, so the service worker and the browser cache share the files
const MAXSIDE = 600;          // long side of every tile, in pixels
const MAXBYTES = 50 * 1024 * 1024;
const GRAIN = 0.25;           // a light touch of grain, like the editor's default feel

const $ = id => document.getElementById(id);
const drop = $('drop'), file = $('file'), grid = $('grid'), status = $('status'), saveBtn = $('save'), shareBtn = $('share'), again = $('again'), tools = $('tools');

// ---------- WebGL2 ----------
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D img; uniform sampler2D lut; uniform int useLut; uniform float uGrain; uniform float uSize; uniform vec2 uRes;
out vec4 o;
const int N = 144;       // Hald level 12 -> 144^3 cube
const int W = 1728;      // lut image is 1728 x 1728
vec3 tex(int r,int g,int b){ int i = r + g*N + b*N*N; return texelFetch(lut, ivec2(i % W, i / W), 0).rgb; }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
}
float grainAt(vec2 p){ return (vnoise(p) + .6*vnoise(p*1.9+37.) + .3*vnoise(p*3.7+11.)) / 1.9 - .5; }
vec3 finish(vec3 col){
  if(uGrain > 0.){
    vec2 p = gl_FragCoord.xy / uSize;
    float n = grainAt(p) * 2.;
    vec3 chroma = vec3(grainAt(p+101.), grainAt(p+203.), grainAt(p+307.)) * 2.;
    float l = dot(col, vec3(.2126,.7152,.0722));
    float w = 1. - .75*pow(abs(l-.5)*2., 2.);
    col += (n*.8 + chroma*.35) * uGrain * .30 * w;
  }
  return clamp(col, 0., 1.);
}
void main(){
  vec2 uv = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes;
  vec4 c = texture(img, uv);
  if(useLut==0){ o = vec4(finish(c.rgb),1.); return; }
  vec3 f = clamp(c.rgb,0.,1.) * float(N-1);
  ivec3 i0 = ivec3(floor(f)); ivec3 i1 = min(i0+1, ivec3(N-1)); vec3 t = f - vec3(i0);
  vec3 c00 = mix(tex(i0.x,i0.y,i0.z), tex(i1.x,i0.y,i0.z), t.x);
  vec3 c10 = mix(tex(i0.x,i1.y,i0.z), tex(i1.x,i1.y,i0.z), t.x);
  vec3 c01 = mix(tex(i0.x,i0.y,i1.z), tex(i1.x,i0.y,i1.z), t.x);
  vec3 c11 = mix(tex(i0.x,i1.y,i1.z), tex(i1.x,i1.y,i1.z), t.x);
  o = vec4(finish(mix(mix(c00,c10,t.y), mix(c01,c11,t.y), t.z)), 1.);
}`;

const glCanvas = document.createElement('canvas');
let gl = null, U = {};
try { gl = glCanvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false, alpha: false }); } catch (e) { gl = null; }

function initGL() {
  const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'img'), 0); gl.uniform1i(gl.getUniformLocation(prog, 'lut'), 1);
  ['useLut', 'uGrain', 'uSize', 'uRes'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}
function upload(unit, bmp, smooth) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  const f = smooth ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

// ---------- film look files (the same ones the editor uses) ----------
const lutBytes = {};
const fetchLut = name => lutBytes[name] || (lutBytes[name] = fetch(`/luts/${name}.png?v=${LUT_VER}`)
  .then(r => { if (!r.ok) throw new Error('look ' + name); return r.blob(); }).catch(e => { delete lutBytes[name]; throw e; }));
const loadLut = async name => { const bmp = await createImageBitmap(await fetchLut(name), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); const t = upload(1, bmp, false); if (bmp.close) bmp.close(); return t; };

// ---------- page ----------
let runId = 0, tiles = [], size = { w: 0, h: 0 }, lastFile = null;
const say = (msg, bad) => { status.textContent = msg || ''; status.classList.toggle('bad', !!bad); };

function buildTiles() {
  grid.textContent = ''; tiles = LOOKS.map(l => {
    const fig = document.createElement('figure'), cv = document.createElement('canvas'), cap = document.createElement('figcaption');
    cv.width = 3; cv.height = 2; cap.textContent = l.name; fig.className = 'tile wait'; fig.append(cv, cap); grid.append(fig);
    return { fig, cv, name: l.name, ok: false };
  });
}

async function decode(f) {
  const full = await createImageBitmap(f, { imageOrientation: 'from-image', premultiplyAlpha: 'none' });   // same options as the editor
  const k = Math.min(1, MAXSIDE / Math.max(full.width, full.height));
  const w = Math.max(1, Math.round(full.width * k)), h = Math.max(1, Math.round(full.height * k));
  if (k === 1) return { bmp: full, w, h };
  const small = await createImageBitmap(full, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  if (full.close) full.close(); return { bmp: small, w, h };
}

async function run(f) {
  const my = ++runId;
  if (!gl) { say('This page needs WebGL2, which your browser does not have. Try a current Chrome, Safari, Edge or Firefox.', true); return; }
  if (!f || !/^image\//.test(f.type || '')) { say('That does not look like a photo. Try a JPG, PNG or WebP.', true); return; }
  if (f.size > MAXBYTES) { say('That file is over 50 MB. Try a smaller one, or use the editor, which handles big files.', true); return; }
  lastFile = f; saveBtn.disabled = true; shareBtn.hidden = true; tools.hidden = false; document.body.classList.add('has');
  say('Reading your photo…');
  let photo;
  try { photo = await decode(f); }
  catch (e) { document.body.classList.remove('has'); say('Your browser cannot open that kind of file here (HEIC is the usual one). Try a JPG or PNG, or open it in the editor, which converts HEIC.', true); return; }
  if (my !== runId) { if (photo.bmp.close) photo.bmp.close(); return; }
  if (!U.uRes) initGL();
  size = { w: photo.w, h: photo.h }; glCanvas.width = photo.w; glCanvas.height = photo.h;
  const imgTex = upload(0, photo.bmp, true); if (photo.bmp.close) photo.bmp.close();
  buildTiles(); tiles.forEach(t => { t.cv.width = size.w; t.cv.height = size.h; t.fig.style.setProperty('--ar', size.w / size.h); });
  const fetches = LOOKS.map(l => l.lut ? fetchLut(l.lut).catch(() => null) : null);      // start every download now, draw each tile as its file arrives
  say('Developing…');
  let failed = 0;
  for (let i = 0; i < LOOKS.length; i++) {
    const l = LOOKS[i], t = tiles[i];
    let tex = null;
    if (l.lut) {
      try { if (!(await fetches[i])) throw new Error('missing'); tex = await loadLut(l.lut); }
      catch (e) { if (my !== runId) { gl.deleteTexture(imgTex); return; } failed++; t.fig.classList.remove('wait'); t.fig.classList.add('fail'); t.fig.querySelector('figcaption').textContent = l.name + ' (could not load)'; continue; }
    }
    if (my !== runId) { if (tex) gl.deleteTexture(tex); gl.deleteTexture(imgTex); return; }     // a newer photo took over
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, imgTex);
    if (tex) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); }
    gl.uniform1i(U.useLut, tex ? 1 : 0); gl.uniform1f(U.uGrain, tex ? GRAIN : 0);               // the Original tile stays untouched: no look, no grain
    gl.uniform1f(U.uSize, 1.2); gl.uniform2f(U.uRes, size.w, size.h);
    gl.viewport(0, 0, size.w, size.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    t.cv.getContext('2d').drawImage(glCanvas, 0, 0); t.ok = true; t.fig.classList.remove('wait');
    if (tex) gl.deleteTexture(tex);
  }
  gl.deleteTexture(imgTex);
  if (my !== runId) return;
  saveBtn.disabled = false; shareBtn.hidden = !canShareFiles();
  say(failed ? `Done, but ${failed} look${failed > 1 ? 's' : ''} did not load. Check your connection and try again.` : 'Done. Save the sheet, or open the editor to export your favourite at full size.', !!failed);
}

// ---------- save / share ----------
function sheetCanvas() {
  const cols = 3, rows = Math.ceil(LOOKS.length / cols), pad = 48, gap = 24, label = 46, foot = 76, cw = size.w, ch = size.h;
  const W = pad * 2 + cols * cw + (cols - 1) * gap, H = pad + rows * (ch + label) + (rows - 1) * gap + foot;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#0b0b24'; x.fillRect(0, 0, W, H);
  tiles.forEach((t, i) => {
    const px = pad + (i % cols) * (cw + gap), py = pad + Math.floor(i / cols) * (ch + label + gap);
    if (t.ok) x.drawImage(t.cv, px, py, cw, ch); else { x.fillStyle = '#1a1a40'; x.fillRect(px, py, cw, ch); }
    x.fillStyle = '#fff'; x.font = '600 24px "Google Sans", system-ui, -apple-system, "Segoe UI", sans-serif'; x.textBaseline = 'middle'; x.fillText(t.name.toUpperCase(), px, py + ch + label / 2 + 2);
  });
  x.fillStyle = 'rgba(255,255,255,.62)'; x.font = '500 22px "Google Sans", system-ui, sans-serif'; x.textAlign = 'right'; x.textBaseline = 'middle';
  x.fillText('Made with Filmroom  ·  filmroom.in', W - pad, H - foot / 2 - 4);
  return c;
}
const toBlob = c => new Promise(res => c.toBlob(res, 'image/png'));
const sheetName = () => ((lastFile && lastFile.name ? lastFile.name.replace(/\.[^.]+$/, '') : 'photo').replace(/[^\w.-]+/g, '-').slice(0, 40) || 'photo') + '-film-sheet.png';
function canShareFiles() { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'])], 'x.png', { type: 'image/png' })] })); } catch (e) { return false; } }

saveBtn.addEventListener('click', async () => {
  const blob = await toBlob(sheetCanvas()); if (!blob) { say('Could not make the image. Try again.', true); return; }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = sheetName(); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});
shareBtn.addEventListener('click', async () => {
  const blob = await toBlob(sheetCanvas()); if (!blob) return;
  try { await navigator.share({ files: [new File([blob], sheetName(), { type: 'image/png' })], title: 'My photo on eight film looks', text: 'Made with Filmroom: filmroom.in/film-sheet/' }); } catch (e) { /* the person closed the share sheet */ }
});

// ---------- choosing a photo ----------
file.addEventListener('change', () => { if (file.files[0]) run(file.files[0]); file.value = ''; });
again.addEventListener('click', () => file.click());
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) run(f); });
window.addEventListener('paste', e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])][0]; if (f) run(f); });
