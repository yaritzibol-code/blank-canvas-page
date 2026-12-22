import { useEffect, useRef } from "react";
import type { GlobeView } from "./scenes";
import "./motion.css";

const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `precision highp float;
uniform vec2 R;uniform vec3 V;uniform sampler2D N,D;
void main(){
vec2 q=(gl_FragCoord.xy-R*.5)/V.z;float d=length(q);
float a=1.-smoothstep(.992,1.,d);
vec3 col=vec3(0.);
if(d<1.){
float z=sqrt(1.-d*d);
float y=q.y*cos(V.y)+z*sin(V.y);
float z1=-q.y*sin(V.y)+z*cos(V.y);
float x=q.x*cos(V.x)-z1*sin(V.x);
float z2=q.x*sin(V.x)+z1*cos(V.x);
vec2 t=vec2(atan(x,z2)/6.2831853+.5,.5-asin(clamp(y,-1.,1.))/3.1415927);
vec3 n=texture2D(N,t).rgb,k=texture2D(D,t).rgb;
float lum=dot(k,vec3(.3,.59,.11));
col=vec3(.012,.045,.1)+vec3(.05,.27,.28)*lum*1.25+n*n*vec3(2.6,1.9,1.05);
float rim=pow(1.-z,2.6);
col+=vec3(.2,.42,.8)*rim*.62;
col*=.55+.45*smoothstep(-1.1,.5,q.x*-.35+q.y*.5+z*.7);
}
float halo=exp(-max(0.,d-1.)*16.)*.34*(1.-a)*smoothstep(1.18,1.04,d);
gl_FragColor=vec4(col*a+vec3(.26,.5,.92)*halo,max(a,halo));}`;

export function Earth({ view }: { view: GlobeView }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const gl = el?.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!el || !gl) return;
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
    let alive = true;
    const load = (unit: number, name: string, src: string) => {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([2, 6, 14, 255]),
      );
      gl.uniform1i(gl.getUniformLocation(prog, name), unit);
      const img = new Image();
      img.onload = () => {
        if (!alive) return;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      };
      img.src = src;
    };
    load(0, "N", "/flightdeck/tierra-noche-2048.webp");
    load(1, "D", "/flightdeck/tierra-dia-1024.webp");
    const uR = gl.getUniformLocation(prog, "R");
    const uV = gl.getUniformLocation(prog, "V");
    let k = 1;
    const fit = () => {
      k = Math.min(window.devicePixelRatio || 1, 1.5);
      el.width = Math.max(1, Math.round(el.clientWidth * k));
      el.height = Math.max(1, Math.round(el.clientHeight * k));
      gl.viewport(0, 0, el.width, el.height);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const r = view.r > 0 ? view.r : Math.min(el.clientWidth, el.clientHeight) * 0.43;
      gl.uniform2f(uR, el.width, el.height);
      gl.uniform3f(uV, view.yaw, view.tilt, r * k);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.setTimeout(() => {
        if (!el.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
      }, 0);
    };
  }, [view]);
  return <canvas ref={ref} className="mpm-layer" aria-hidden="true" />;
}
