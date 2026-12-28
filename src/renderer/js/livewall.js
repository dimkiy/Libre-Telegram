// Живые обои: шесть стилей, которые рисует видеокарта (WebGL). Кадры считаются с частотой из профиля
// производительности, в уменьшенном размере и только пока окно активно.
import { isActive, onActive } from './active.js';
import { on } from './state.js';
import { perf } from './features.js';

export const STYLES = ['Шёлковые ленты', 'Каустика', 'Жидкий металл', 'Рельеф', 'Сияние', 'Ртуть'];

const HEAD = `precision highp float;
uniform vec2 r; uniform float t; uniform vec3 c;
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return ns(p)*.55+ns(p*2.03+7.1)*.29+ns(p*4.1+3.7)*.16; }
vec3 st(vec2 u, vec2 p);
void main(){ vec2 u=gl_FragCoord.xy/r; vec2 p=(gl_FragCoord.xy-.5*r)/r.y; vec3 k=st(u,p);
  k*=c; k+=(h1(gl_FragCoord.xy+fract(t))-.5)*.012; gl_FragColor=vec4(clamp(k,0.,1.),1.); }
`;
const BODY = [
// ленты расходятся веером из угла
`vec3 st(vec2 u, vec2 p){ vec2 o=p-vec2(-1.15,-.75); float a=atan(o.y,o.x), d=length(o); float s=0.;
  float w=a*7.+sin(d*2.2-t*.22)*.7+sin(d*.9+t*.13)*.9; float f=fract(w); float e=smoothstep(0.,.08,f);
  s=pow(f,2.6)*e; float w2=a*13.+sin(d*3.1+t*.17)*.6; s=s*.8+pow(fract(w2),5.)*.28;
  float sh=.35+.65*smoothstep(-.2,1.,sin(d*2.4-t*.3+w*.6));
  return vec3(.035,.037,.043)+vec3(.80,.82,.86)*s*sh*.62; }`,
// сетка света на дне бассейна
`vec3 st(vec2 u, vec2 p){ vec2 q=p*5.2; vec2 i=q; float k=0.; float tt=t*.32+9.;
  for(int n=0;n<4;n++){ float m=tt*(1.-.32/float(n+1)); i=q+vec2(cos(m-i.x)+sin(m+i.y),sin(m-i.y)+cos(m+i.x));
    k+=1./length(vec2(q.x/(sin(i.x+m)/.0052),q.y/(cos(i.y+m)/.0052))); }
  k=1.17-pow(max(k/4.*.26,0.),1.4)*.001; vec2 g=vec2(ns(q*1.1+tt*.5),ns(q*1.1-tt*.4+9.)); float v=1.-abs(2.*ns(q*.9+g*1.7+tt*.25)-1.);
  float w=1.-abs(2.*ns(q*1.5-g*1.4-tt*.2+4.)-1.); float l=pow(v,9.)*.75+pow(w,11.)*.5;
  return vec3(.014,.016,.02)+vec3(.82,.88,.95)*l*(.6+.4*k*0.+.4*g.x); }`,
// вертикальные складки металла
`vec3 st(vec2 u, vec2 p){ float b=fb(vec2(p.x*1.3,p.y*.55-t*.05)); float x=p.x*4.2+b*3.4+sin(p.y*1.7+t*.16)*.35;
  float n=sin(x*2.1), m=cos(x*2.1+b*4.); float s=pow(max(n*.5+.5,0.),3.)*.55+pow(max(m*.5+.5,0.),18.)*.6;
  float dk=smoothstep(-1.,.4,sin(x*1.05)); return vec3(.03,.031,.035)+vec3(.78,.79,.82)*s*dk*.72; }`,
// линии высот на тёмном бархате
`vec3 st(vec2 u, vec2 p){ float z=fb(p*1.55+vec2(t*.018,-t*.012))+.35*fb(p*.8-t*.01); float k=z*17.;
  float f=abs(fract(k)-.5); float px=17.*3.1/r.y; float l=1.-smoothstep(px*.6,px*2.2,f);
  float sh=smoothstep(.35,.95,z); return vec3(.062,.063,.069)+vec3(.075)*sh+vec3(.34,.35,.37)*l*(.35+.65*sh)*.62; }`,
// северное сияние
`vec3 st(vec2 u, vec2 p){ vec3 k=vec3(.018,.02,.03); for(int n=0;n<3;n++){ float f=float(n); float y=.12-f*.17+.22*(ns(vec2(p.x*1.3+f*4.+t*.05,t*.06+f))-.5)*2.;
    float d=p.y-y; float s=exp(-max(d,0.)*5.5)*smoothstep(-.05,.02,d); float ray=.55+.45*ns(vec2(p.x*22.+f*9.+t*.35,f*3.+t*.1));
    k+=mix(vec3(.42,.86,.74),vec3(.52,.46,.92),f*.5)*s*ray*(.50-f*.11); } return k; }`,
// капли ртути
`vec3 st(vec2 u, vec2 p){ float f=0.; vec2 g=vec2(0.); for(int n=0;n<6;n++){ float i=float(n); vec2 o=vec2(sin(t*(.11+i*.017)+i*2.1)*.85,cos(t*(.09+i*.021)+i*1.7)*.42);
    vec2 d=p-o; float q=.028+.011*mod(i,3.); float e=dot(d,d)+.002; f+=q/e; g-=2.*q*d/(e*e); }
  float in1=smoothstep(.98,1.06,f); vec3 nn=normalize(vec3(-g*.09,1.)); float hl=pow(max(dot(nn,normalize(vec3(.45,.65,.6))),0.),26.);
  float rim=pow(1.-nn.z,2.); float bg=.035+.05*fb(p*1.6+t*.02); float en=.5+.5*sin(nn.y*7.+nn.x*3.);
  vec3 m=vec3(.10,.105,.115)+vec3(.55,.56,.59)*en*(.25+.55*rim)+hl*.85; return mix(vec3(bg),m*.8,in1); }`,
];
const VS = 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }';

const rgb = (hex) => { const n = parseInt(/^#([0-9a-f]{6})$/i.exec(hex || '')?.[1] || 'ffffff', 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

// один контекст WebGL и программа на каждый стиль
class Gl {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.programs = [];
    this.gl = this.canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.programs = []; this.setup(); this.onrestore?.(); });
    this.setup();
  }
  get ok() { return !!this.gl && !this.lost; }
  // без видеокарты WebGL считает процессор — тогда показываем неподвижный кадр
  get software() {
    if (this.soft === undefined) {
      const d = this.gl?.getExtension('WEBGL_debug_renderer_info');
      this.soft = /swiftshader|llvmpipe|software|basic render/i.test(d ? this.gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '');
    }
    return this.soft;
  }
  setup() {
    const g = this.gl;
    if (!g) return;
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  }
  program(i) {
    if (this.programs[i]) return this.programs[i];
    const g = this.gl, p = g.createProgram();
    for (const [type, src] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, HEAD + BODY[i]]]) {
      const s = g.createShader(type);
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS) && !g.isContextLost()) console.error('обои', STYLES[i], g.getShaderInfoLog(s));
      g.attachShader(p, s);
    }
    g.bindAttribLocation(p, 0, 'a');
    g.linkProgram(p);
    return (this.programs[i] = { p, r: g.getUniformLocation(p, 'r'), t: g.getUniformLocation(p, 't'), c: g.getUniformLocation(p, 'c') });
  }
  draw(style, tint, time, w, h) {
    if (!this.ok) return false;
    const g = this.gl, k = this.program(style);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    g.viewport(0, 0, w, h);
    g.useProgram(k.p);
    g.uniform2f(k.r, w, h);
    g.uniform1f(k.t, time);
    g.uniform3fv(k.c, rgb(tint));
    g.drawArrays(g.TRIANGLES, 0, 3);
    return true;
  }
}

const clampStyle = (i) => Math.max(0, Math.min(BODY.length - 1, i | 0));

// ---------- основной слой ----------
let main = null, cur = null, timer = 0, rate = 0, clock = 40, last = 0;

function size() {
  const box = cur.el.getBoundingClientRect(), k = perf().scale;
  // больше 1600 точек по ширине считать незачем: картинка мягкая
  const w = Math.max(16, Math.min(1600, Math.round(box.width * k))), h = Math.max(16, Math.round(w * box.height / Math.max(1, box.width)));
  return [w, h];
}
function frame() {
  if (!cur) return;
  if (!cur.el.isConnected) { unmount(); return; }
  const now = performance.now();
  if (rate) clock += Math.min(0.1, (now - last) / 1000);
  last = now;
  main.draw(cur.style, cur.tint, clock, ...cur.size);
}
function sync() {
  if (!cur) { clearInterval(timer); timer = 0; rate = 0; return; }
  cur.size = size();
  const fps = cur.motion && isActive() && !main.software && !matchMedia('(prefers-reduced-motion: reduce)').matches ? perf().fps : 0;
  if (fps !== rate) {
    clearInterval(timer);
    timer = fps ? setInterval(frame, 1000 / fps) : 0;
    rate = fps;
    last = performance.now();
  }
  if (!fps) frame();
}
const ro = new ResizeObserver(() => { if (cur) { cur.size = size(); if (!rate) frame(); } });

export function mountLive(el, { style = 0, tint = '#ffffff', motion = true }) {
  main ??= new Gl();
  if (!main.gl) { el.classList.add('wp-nogl'); return; }
  main.onrestore = sync;
  if (cur?.el !== el) { if (cur) ro.unobserve(cur.el); ro.observe(el); }
  cur = { el, style: clampStyle(style), tint, motion: motion !== false };
  main.canvas.className = 'wp-gl';
  if (main.canvas.parentNode !== el) el.append(main.canvas);
  cur.size = size();
  frame();
  sync();
}
export function unmount() {
  if (!cur) return;
  ro.unobserve(cur.el);
  cur = null;
  main.canvas.remove();
  sync();
}
onActive(sync);
on('settings', ({ k }) => { if (k === 'perf') sync(); });
export const liveRate = () => rate;

// ---------- неподвижные картинки для выбора стиля ----------
let aux = null;
export function thumb(style, tint, w = 220, h = 124) {
  aux ??= new Gl();
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.className = 'wp-gl';
  // считаем крупнее и уменьшаем: тонкие линии «Рельефа» в маленьком размере пропали бы
  const k = w < 300 ? 3 : 1;
  if (aux.draw(clampStyle(style), tint, 40, w * k, h * k)) { const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(aux.canvas, 0, 0, w, h); }
  return c;
}
