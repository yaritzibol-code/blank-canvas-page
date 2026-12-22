import { useEffect, useRef } from "react";
import "./motion.css";

export type SkyMood = "win" | "loss" | "draw" | "versus" | "storm" | "night";

interface Palette {
  deep: string;
  mid: string;
  light: string;
  sun: [number, number, number];
  drift: [number, number];
  cover: number;
  split: number;
  flash: number;
}

const MOODS: Record<SkyMood, Palette> = {
  win: {
    deep: "#0a0f1f",
    mid: "#6b4a17",
    light: "#f3cd84",
    sun: [0.5, 0.8, 0.82],
    drift: [0.05, 0.02],
    cover: 0.52,
    split: 0,
    flash: 0,
  },
  loss: {
    deep: "#070208",
    mid: "#4a0d20",
    light: "#d8486a",
    sun: [0.5, 0.92, 0.45],
    drift: [-0.03, -0.045],
    cover: 0.66,
    split: 0,
    flash: 0.35,
  },
  draw: {
    deep: "#030a18",
    mid: "#163d70",
    light: "#a9cdf5",
    sun: [0.5, 0.72, 0.6],
    drift: [0.035, 0],
    cover: 0.55,
    split: 0,
    flash: 0,
  },
  versus: {
    deep: "#000000",
    mid: "#5a6b86",
    light: "#ffffff",
    sun: [0.5, 0.5, 0.5],
    drift: [0.22, 0.03],
    cover: 0.46,
    split: 1,
    flash: 0,
  },
  storm: {
    deep: "#05030f",
    mid: "#2c2159",
    light: "#b9a4ff",
    sun: [0.5, 0.95, 0.3],
    drift: [0.12, 0.05],
    cover: 0.74,
    split: 0,
    flash: 1,
  },
  night: {
    deep: "#02070f",
    mid: "#0f2a52",
    light: "#5f93d6",
    sun: [0.5, 0.1, 0.5],
    drift: [0.03, 0.01],
    cover: 0.5,
    split: 0,
    flash: 0,
  },
};

const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `precision highp float;
uniform vec2 R;uniform float T;uniform vec3 A,B,C,S;uniform vec2 D;uniform float K,X,F,N;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float m(vec2 p){float v=0.,a=.5;mat2 r=mat2(1.6,1.2,-1.2,1.6);
for(int i=0;i<5;i++){v+=a*n(p);p=r*p;a*=.5;}return v;}
void main(){
vec2 u=gl_FragCoord.xy/R;vec2 q=(u-.5)*vec2(R.x/R.y,1.);
float side=1.;
if(X>.5){float e=N>.5?(u.y-(.5+(.5-u.x)*-.13)):((.42+u.y*.16)-u.x);side=e>0.?-1.:1.;}
vec2 g=N>.5&&X>.5?vec2(0.,D.x*side):vec2(D.x*side,D.y);
vec2 z=q*vec2(1.5,2.3);
z+=vec2(-g.x,-g.y)*T;
float w=m(z*.8+vec2(T*.02,3.));
float d=m(z+w*1.4);
float e=m(z*2.1+vec2(9.,w*2.)-g*T*.8);
float c=smoothstep(1.-K,1.-K+.42,d*.72+e*.36);
vec2 sp=(S.xy-.5)*vec2(R.x/R.y,1.);
float l=length((q-sp)*vec2(.75,1.25));
float glow=S.z*exp(-l*2.3);
float lit=clamp((m(z+w*1.4+normalize(sp-q+.001)*.13)-d)*-2.6+.5,0.,1.);
vec3 sky=mix(A,B,glow*1.1+.12);
vec3 cl=mix(B*.55,C,clamp(lit*.55+glow*.75,0.,1.));
vec3 col=mix(sky,cl,c*(.45+.55*glow+.18));
col+=C*pow(glow,3.)*.55;
float s1=floor(T*1.7),fl=step(.72,h(vec2(s1,3.)))*exp(-fract(T*1.7)*7.);
float fx=h(vec2(s1,8.));
col+=C*F*fl*exp(-abs(u.x-fx)*3.5)*(c*.9+.1);
col*=1.-.35*dot(q,q)*.6;
gl_FragColor=vec4(col,1.);}`;

function rgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

export function Sky({ mood, className = "" }: { mood: SkyMood; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const gl = el.getContext("webgl", { antialias: false, alpha: false, depth: false });
    if (!gl) return;
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const m = MOODS[mood];
    gl.uniform3fv(u("A"), rgb(m.deep));
    gl.uniform3fv(u("B"), rgb(m.mid));
    gl.uniform3fv(u("C"), rgb(m.light));
    gl.uniform3fv(u("S"), m.sun);
    gl.uniform2fv(u("D"), m.drift);
    gl.uniform1f(u("K"), m.cover);
    gl.uniform1f(u("X"), m.split);
    gl.uniform1f(u("F"), m.flash);
    const uR = u("R");
    const uT = u("T");
    const uN = u("N");
    let width = 440;
    const fit = () => {
      const ratio = el.clientHeight / Math.max(1, el.clientWidth);
      const w = Math.round(ratio > 1 ? width * 0.55 : width);
      el.width = w;
      el.height = Math.max(1, Math.round(w * ratio));
      gl.viewport(0, 0, el.width, el.height);
      gl.uniform2f(uR, el.width, el.height);
      gl.uniform1f(uN, window.innerWidth <= 640 ? 1 : 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seed = 20 + Math.random() * 40;
    let raf = 0;
    let t = 0;
    let prev = performance.now();
    let slow = 0;
    const loop = (now: number) => {
      const dt = (now - prev) / 1000;
      prev = now;
      t += Math.min(0.1, dt);
      slow = dt > 0.028 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 40 && width > 200) {
        width = Math.round(width * 0.7);
        slow = 0;
        fit();
      }
      gl.uniform1f(uT, seed + t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.setTimeout(() => {
        if (!el.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
      }, 0);
    };
  }, [mood]);
  return (
    <canvas key={mood} ref={ref} className={`mpm-sky is-${mood} ${className}`} aria-hidden="true" />
  );
}
