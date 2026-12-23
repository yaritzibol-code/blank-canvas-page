import { useEffect, useRef } from "react";
import { base, cabina, entre, suave, torre, type Camara } from "./camara";
import { CAMPOS, PISTA_LARGO, TORRE, enFinal, mundo } from "./mundo";
import type { Ojo, Vista } from "./ojo";
import "@/components/mp/motion/motion.css";

export interface EstadoCampo {
  vista: Vista;
  avance: number | null;
  item: number;
  seccion: number;
  aviones: number;
  centro: number;
  lado: number;
  cerca?: number;
}

const CIELO_V = "attribute vec2 p;varying vec2 q;void main(){q=p;gl_Position=vec4(p,.999,1.);}";
const CIELO_F = `precision highp float;varying vec2 q;
uniform vec3 D,U,F,E,D1,U1,F1;uniform vec2 H;uniform float O,T,X,V;uniform sampler2D N;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float m(vec2 p){return n(p)*.55+n(p*2.1+7.)*.3+n(p*4.3+3.)*.15;}
float banda(float v,float a,float b,float w){return smoothstep(a-w,a+w,v)*(1.-smoothstep(b-w,b+w,v));}
float capsula(vec2 p,vec2 a,vec2 b,float r){vec2 v=p-a,u=b-a;return length(v-u*clamp(dot(v,u)/dot(u,u),0.,1.))-r;}
vec2 caja(vec3 o,vec3 i,vec3 a,vec3 b){vec3 n=(a-o)*i,f=(b-o)*i,s=min(n,f),t=max(n,f);
return vec2(max(max(s.x,s.y),s.z),min(min(t.x,t.y),t.z));}
vec3 suelo(vec2 p,float d){
float w=max(.5,d*.0022);
vec3 c=vec3(.007,.015,.028)*(.65+.7*m(p*.006));
float pista=banda(p.x,-38.,38.,w)*banda(p.y,-30.,3230.,w*2.);
float rod=banda(p.x,187.,213.,w)*banda(p.y,-32.,3232.,w*2.);
float z=p.y-10.;float u=z-620.*floor(z/620.+.5);
float con=banda(u,-13.,13.,w)*banda(p.x,36.,190.,w)*banda(p.y,-20.,3220.,w);
float v=p.y-1500.;v=v-600.*clamp(floor(v/600.+.5),-1.,1.);
float con2=banda(v,-13.,13.,w)*banda(p.x,212.,330.,w);
float plat=banda(p.x,320.,520.,w)*banda(p.y,720.,2480.,w*2.);
float lote=banda(p.x,676.,904.,w)*banda(p.y,690.,1372.,w*2.);
vec3 asf=vec3(.026,.033,.046)*(.85+.3*n(p*.09));
c=mix(c,asf,max(max(pista,rod),max(con,con2)));
c=mix(c,vec3(.042,.05,.064)*(.88+.24*n(p*.05)),max(plat,lote*.7));
float cerca=1.-smoothstep(700.,2600.,d);
float raya=banda(abs(p.x),0.,.9,w*.4)*step(.4,fract(p.y/50.))+banda(abs(p.x),6.,30.,.3)*step(.5,fract(p.x/3.6))*banda(p.y,8.,46.,1.);
c+=vec3(.2,.21,.22)*raya*pista*cerca*smoothstep(120.,340.,d);
float lz=mod(p.y+30.,60.)-30.;
c+=vec3(.2,.19,.16)*exp(-pow((abs(p.x)-34.)/11.,2.)-lz*lz/420.)*banda(p.y,-20.,3230.,20.);
c+=vec3(.26,.25,.22)*exp(-p.x*p.x/500.)*banda(p.y,-1090.,10.,24.)*.6;
c+=vec3(.05,.3,.14)*exp(-pow((p.y+4.)/9.,2.))*banda(p.x,-46.,46.,8.);
float fz=mod(p.y-780.+52.,104.)-52.;vec2 l=vec2(p.x-478.,fz);
float charco=exp(-dot(l*vec2(.62,1.),l*vec2(.62,1.))/1500.)+.55*exp(-dot(l*vec2(.35,.8),l*vec2(.35,.8))/1500.);
c+=vec3(.5,.36,.2)*charco*plat*.62;
vec2 k=vec2(mod(p.x-700.+22.5,45.)-22.5,mod(p.y-720.+31.,62.)-31.);
c+=vec3(.2,.25,.32)*exp(-dot(k,k)/240.)*lote*.42;c+=vec3(.16,.13,.09)*banda(p.x,585.,600.,w)*banda(p.y,700.,2500.,w)*(.5+.5*exp(-pow(mod(p.y,40.)-20.,2.)/70.));
float carro=step(.42,h(floor(vec2(p.x/9.,p.y/3.))))*banda(fract(p.x/9.),.2,.75,.05)*banda(fract(p.y/3.),.2,.8,.06);
c=mix(c,vec3(.06,.07,.09)*(1.+2.*h(floor(vec2(p.x/9.,p.y/3.)+9.))),carro*lote*cerca*.8);
return c;}
vec3 fachada(vec3 p,float s,float d,vec3 base,vec3 luz){
float cerca=1.-smoothstep(260.,1500.,d);
vec2 c=vec2(s/3.4,(p.y-1.4)/4.8);float on=step(.4,h(floor(c)+3.));
float vid=banda(fract(c.x),.06,.94,.05)*banda(fract(c.y),.24,.78,.05)*step(0.,c.y)*step(c.y,3.);
float v=vid*(.1+on*(.3+.5*h(floor(c)+8.)));
vec3 x=base*(1.+.35*banda(p.y,14.6,16.,.2)+.5*exp(-p.y*.45));
return mix(x+luz*.22,x*(1.-vid*.5)+luz*v,cerca);}
void main(){
vec3 r=normalize(F+D*(q.x-X)*H.x+U*(q.y-O)*H.y);
float e=r.y,a=atan(r.x,r.z),k=max(e,0.);
if(a>1.6)a-=6.2832;
vec3 hondo=vec3(.006,.018,.05),medio=vec3(.018,.066,.17),bajo=vec3(.075,.18,.35),oro=vec3(.95,.55,.24);
vec3 c=mix(bajo,medio,smoothstep(0.,.11,k));
c=mix(c,hondo,smoothstep(.07,.46,k));
float s=exp(-pow((a-.16)/.95,2.));
c+=oro*exp(-k*24.)*(.12+.5*s)+vec3(.55,.2,.16)*exp(-k*9.)*s*.13;
float nb=m(vec2(a*2.6+T*.004,k*21.-T*.002));
float cn=smoothstep(.5,.82,nb)*smoothstep(0.,.03,k)*smoothstep(.36,.08,k);
c=mix(c,vec3(.02,.045,.1)+oro*exp(-k*13.)*s*.36,cn*.7);
vec2 g=vec2(a*190.,e*190.);float es=h(floor(g));
float pt=smoothstep(.42,0.,length(fract(g)-.5));
c+=vec3(.8,.9,1.)*step(.986,es)*pt*smoothstep(.09,.34,k)*(.45+.35*sin(T*(1.+es*2.)+es*90.))*(1.-cn);
float b=exp(min(e,0.)*30.);
vec3 bruma=vec3(.006,.013,.028)+(bajo*.5+oro*.3*(.25+s))*b*.5;
vec3 piso=bruma+vec3(.05,.032,.018)*m(vec2(a*9.,-1./min(e,-.004)*.12))*smoothstep(0.,-.02,e)*exp(e*7.);
float t=1e6;
if(e<-.0006){t=E.y/-e;if(t<9000.){vec2 p=E.xz+r.xz*t;piso=mix(suelo(p,t),piso,smoothstep(1400.,7000.,t));}}
c=mix(piso,c,smoothstep(-.0016,.0016,e));
vec3 i=1./(r+vec3(1e-5));
vec2 w=caja(E,i,vec3(522.,0.,740.),vec3(574.,16.,2460.));
if(w.x<w.y&&w.x>0.&&w.x<t){vec3 p=E+r*w.x;float f=exp(-w.x/3800.)*smoothstep(0.,w.x*.0045,w.y-w.x);vec3 x;
if(p.y>15.96){vec2 u=vec2(p.x-548.,mod(p.z,46.)-23.);
x=vec3(.03,.04,.058)*(.8+.4*n(p.xz*.12))+vec3(.02,.026,.036)*step(max(abs(u.x)-7.,abs(u.y)-4.),0.)+vec3(.09,.065,.035)*banda(p.x,521.,525.,.6);}
else if(p.x<522.2)x=fachada(p,p.z,w.x,vec3(.085,.075,.068),vec3(.8,.56,.3));
else x=fachada(p,abs(p.z-740.)<.3?p.x:p.z,w.x,vec3(.034,.044,.062),vec3(.62,.46,.27));
c=mix(piso,x,f);t=w.x;}
w=caja(E,i,vec3(250.,0.,2560.),vec3(430.,26.,2660.));
if(w.x<w.y&&w.x>0.&&w.x<t){vec3 p=E+r*w.x;float f=exp(-w.x/3800.)*smoothstep(0.,w.x*.0045,w.y-w.x);
vec3 x=p.y>25.9?vec3(.024,.032,.046):vec3(.03,.036,.05)+vec3(.55,.42,.26)*banda(fract((p.x-250.)/60.),.12,.88,.02)*banda(p.y,1.,17.,1.)*step(p.z,2561.)*.1;
c=mix(piso,x,f);t=w.x;}
if(V>.001){vec3 j=normalize(E+r*min(t,9000.)-vec3(640.,66.,1500.));float l=dot(j,F1);if(l>.05){vec2 g=vec2(dot(j,D1),dot(j,U1))/l;
vec2 uv=vec2((g.x+.8)/1.35,(.08-g.y)/.4);
float z=smoothstep(.0025,-.003,e)*smoothstep(0.,mix(.12,.015,V),uv.x)*smoothstep(1.,mix(.86,.985,V),uv.x)*smoothstep(1.,.9,uv.y);
vec3 x=texture2D(N,uv).rgb;x=mix(x*1.12,bruma*1.1,exp(e*110.)*.5);
c=mix(c,x,z*V);}}
c*=1.-.18*dot(q,q)*.5;
gl_FragColor=vec4(c+(h(gl_FragCoord.xy+fract(T))-.5)*.012,1.);}`;

const LUZ_V = `attribute vec3 p;attribute vec4 c;attribute vec4 k;
uniform vec3 E,D,U,F;uniform vec2 H;uniform float O,T,P,Q,I,S,W,X,V;
varying vec4 v;varying float g;
void main(){
vec3 w=p;float a=k.w,tam=c.a;
if(k.x>3.5&&k.x<4.5)w.z=-9000.+18000.*fract(k.y+k.z*T*.0016);
vec3 d=w-E;float z=dot(d,F);
if(z<4.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;v=vec4(0.);g=0.;return;}
vec3 col=c.rgb;
a*=1.-V*(k.x>1.5&&k.x<2.5?.35:.96);
if(k.x>.5&&k.x<1.5)a*=.78+.22*sin(T*(1.+k.y*3.)+k.y*60.);
if(k.x>1.5&&k.x<2.5){float f=fract(T*.62-k.y*.72);a*=exp(-f*17.)*1.5;}
if(k.x>2.5&&k.x<3.5)a*=.1+.9*pow(.5+.5*sin(T*1.9+k.y*6.28),5.);
if(k.x>4.5){
float h=step(k.z,I+.1);
col=mix(col,vec3(1.,.72,.3),h);tam*=1.+h*.35;
float s=k.z<8.5?1.:k.z<14.5?2.:3.;
if(S>.5)a*=abs(s-S)<.5?1.35:.22;}
float px=tam*P/z;
float mn=2.4*Q;
if(px<mn){a*=pow(px/mn,.8);px=mn;}
px=min(px,58.*Q);
a*=exp(-z/21000.)*smoothstep(4.,60.,z);
gl_Position=vec4(dot(d,D)/z/H.x+X,dot(d,U)/z/H.y+O,0.,1.);
if(W>.5){a*=.17;px*=2.6;}
gl_PointSize=px;v=vec4(col,a);g=smoothstep(12.*Q,44.*Q,px);}`;
const LUZ_F = `precision highp float;varying vec4 v;varying float g;uniform float W;
void main(){vec2 u=gl_PointCoord*2.-1.;float d=length(u);
if(W>.5){float y=exp(-u.x*u.x*90.)*exp(-u.y*u.y*2.6)*(1.-smoothstep(.7,1.,abs(u.y)));gl_FragColor=vec4(v.rgb*y*v.a,1.);return;}
if(d>1.)discard;
float n=exp(-d*d*26.),a=exp(-d*d*5.2)*.36*(1.-smoothstep(.75,1.,d));
float f=exp(-abs(u.y)*38.)*exp(-abs(u.x)*3.2)*g*.55*(1.-smoothstep(.8,1.,abs(u.x)));
gl_FragColor=vec4((v.rgb*(a+f+n*.9)+vec3(1.)*n*n*.75)*v.a,1.);}`;

function programa(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram | null {
  const p = gl.createProgram();
  if (!p) return null;
  for (const [tipo, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(tipo)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

function trafico(t: number, k: number, n: number, out: Float32Array): number {
  let j = 0;
  const pon = (
    x: number,
    y: number,
    z: number,
    c: [number, number, number],
    tam: number,
    a: number,
  ) => {
    if (a < 0.01 || (j + 1) * CAMPOS > out.length) return;
    out.set([x, y, z, c[0], c[1], c[2], tam, 0, 0, 0, a], j * CAMPOS);
    j++;
  };
  for (let i = 0; i < n; i++) {
    const { y, z, s, largo } = enFinal(t, n, i);
    const a = Math.min(1, s / 900) * Math.min(1, (largo - s) / 700) * k;
    const pulso = Math.exp(-(((t * 0.85 + i * 0.37) % 1) * 15));
    pon(0, y, z, [1, 0.97, 0.9], z < 300 ? 74 : 40, a * 1.25);
    pon(-17, y + 2, z - 8, [1, 0.2, 0.14], 14, a);
    pon(17, y + 2, z - 8, [0.2, 1, 0.5], 14, a);
    pon(0, y + 7, z - 26, [1, 1, 1], 60, a * pulso);
  }
  for (let i = 0; i < 3; i++) {
    const u = (t * (0.006 + i * 0.0014) + i * 0.37) % 1;
    const a = Math.sin(u * Math.PI);
    const x = (u - 0.5) * (i % 2 ? -15000 : 15000);
    const y = 1100 + i * 640 + u * 420;
    const z = 8200 + i * 2300;
    const pulso = Math.exp(-(((t * 0.8 + i * 0.4) % 1) * 13));
    pon(x, y, z, [0.8, 0.9, 1], 20, a * 0.4);
    pon(x, y, z, [1, 1, 1], 72, a * pulso);
    pon(x + 30, y - 6, z, [1, 0.2, 0.14], 22, a * 0.6);
  }
  const giro = t * 2.1;
  const faro = (d: number) => Math.pow(Math.max(0, Math.cos(giro + d)), 70);
  pon(TORRE[0], TORRE[1] + 18, TORRE[2], [1, 1, 0.95], 88, faro(0) * (1 - k));
  pon(TORRE[0], TORRE[1] + 18, TORRE[2], [0.25, 1, 0.55], 88, faro(Math.PI) * (1 - k));
  const u = (t * 0.026) % 1;
  const zd = 300 + suave(u) * PISTA_LARGO * 1.25;
  const yd = Math.max(5, (zd - 1900) * 0.17);
  const ad = Math.min(1, u * 9) * Math.min(1, (1 - u) * 5) * (1 - k);
  pon(0, yd, zd, [1, 1, 1], 26, ad * 0.8);
  pon(0, yd + 4, zd, [1, 0.2, 0.14], 44, ad * Math.exp(-(((t * 0.95) % 1) * 12)));
  return j;
}

export function Campo({
  estado,
  ojo,
  className = "",
  ligero = false,
  inicio,
  pausa = false,
}: {
  estado: EstadoCampo;
  ojo: Ojo;
  className?: string;
  ligero?: boolean;
  inicio?: number;
  pausa?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const vivo = useRef(estado);
  vivo.current = estado;
  const quieta = useRef(pausa);
  quieta.current = pausa;
  const desde = useRef(inicio);
  const pintar = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = ref.current;
    const gl = el?.getContext("webgl", { antialias: false, alpha: false, depth: false });
    if (!el || !gl) return;
    const cielo = programa(gl, CIELO_V, CIELO_F);
    const luz = programa(gl, LUZ_V, LUZ_F);
    if (!cielo || !luz) return;
    const movil = window.innerWidth < 700;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { datos, total, mojadas } = mundo(movil || ligero ? 0.55 : 1);

    const tri = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tri);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const fijas = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fijas);
    gl.bufferData(gl.ARRAY_BUFFER, datos, gl.STATIC_DRAW);
    const movibles = gl.createBuffer();
    const cola = new Float32Array(CAMPOS * 96);
    gl.bindBuffer(gl.ARRAY_BUFFER, movibles);
    gl.bufferData(gl.ARRAY_BUFFER, cola.byteLength, gl.DYNAMIC_DRAW);

    const uc = (n: string) => gl.getUniformLocation(cielo, n);
    const ul = (n: string) => gl.getUniformLocation(luz, n);
    const C = {
      D: uc("D"),
      U: uc("U"),
      F: uc("F"),
      H: uc("H"),
      O: uc("O"),
      T: uc("T"),
      X: uc("X"),
      E: uc("E"),
      V: uc("V"),
      N: uc("N"),
      D1: uc("D1"),
      U1: uc("U1"),
      F1: uc("F1"),
    };
    const L = Object.fromEntries(
      ["E", "D", "U", "F", "H", "O", "T", "P", "Q", "I", "S", "W", "X", "V"].map((n) => [n, ul(n)]),
    ) as Record<string, WebGLUniformLocation | null>;
    const ap = gl.getAttribLocation(cielo, "p");
    const at = (["p", "c", "k"] as const).map((n) => gl.getAttribLocation(luz, n));

    const foto = gl.createTexture();
    let fotoLista = 0;
    const fija = base(torre(0, 0), 1.6);
    let espera = 0;
    if (!ligero || vivo.current.vista === "torre") {
      gl.bindTexture(gl.TEXTURE_2D, foto);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (gl.isContextLost()) return;
        gl.bindTexture(gl.TEXTURE_2D, foto);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        fotoLista = quieto ? 1 : 0.001;
        if (quieto) pintar.current?.();
      };
      espera = window.setTimeout(
        () => {
          img.src = `/rtari/vista-torre${movil ? "-movil" : ""}.webp`;
        },
        vivo.current.vista === "torre" ? 0 : 600,
      );
    }

    let q = ligero ? (movil ? 1.25 : 1) : movil ? 1.75 : 1.5;
    let dpr = 1;
    const medir = () => {
      dpr = Math.min(window.devicePixelRatio || 1, q);
      el.width = Math.max(1, Math.round(el.clientWidth * dpr));
      el.height = Math.max(1, Math.round(el.clientHeight * dpr));
      ojo.w = el.clientWidth;
      ojo.h = el.clientHeight;
    };
    medir();

    let k = vivo.current.vista === "torre" ? 1 : 0;
    let avance = desde.current ?? vivo.current.avance ?? (vivo.current.cerca ?? 0.2) - 0.1;
    let item = vivo.current.item;
    let centro = vivo.current.centro;
    let lado = vivo.current.lado;
    let t = 6;

    const cuadro = (dt: number, paso = dt) => {
      const s = vivo.current;
      t += dt;
      const meta = s.vista === "torre" ? 1 : 0;
      if (quieto) k = meta;
      else k += Math.sign(meta - k) * Math.min(Math.abs(meta - k), paso / 2.1);
      const va = s.avance ?? (s.cerca ?? 0.2) + 0.2 * (1 - Math.exp(-(t - 6) / 60));
      avance = quieto ? va : avance + (va - avance) * Math.min(1, dt * 0.9);
      item = quieto ? s.item : item + (s.item - item) * Math.min(1, dt * 4);
      centro += (s.centro - centro) * (quieto ? 1 : Math.min(1, dt * 3));
      lado += (s.lado - lado) * (quieto ? 1 : Math.min(1, dt * 3));
      const cam: Camara =
        k <= 0 ? cabina(avance, t) : k >= 1 ? torre(t) : entre(cabina(avance, t), torre(t), k);
      const w = el.width;
      const h = el.height;
      const b = base(cam, w / h);
      ojo.base = b;
      ojo.t = t;
      ojo.k = k;
      ojo.centro = centro;
      ojo.lado = lado;
      ojo.avance = avance;
      const off = 1 - 2 * centro;
      gl.viewport(0, 0, w, h);
      gl.disable(gl.BLEND);
      gl.useProgram(cielo);
      gl.bindBuffer(gl.ARRAY_BUFFER, tri);
      gl.enableVertexAttribArray(ap);
      gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
      gl.uniform3fv(C.D!, b.d);
      gl.uniform3fv(C.U!, b.u);
      gl.uniform3fv(C.F!, b.f);
      gl.uniform3fv(C.E!, b.ojo);
      if (fotoLista > 0) fotoLista = Math.min(1, fotoLista + dt * 1.6);
      const x = Math.max(0, Math.min(1, (k - 0.46) / 0.44));
      const v = x * x * (3 - 2 * x) * fotoLista;
      gl.uniform1f(C.V!, v);
      gl.uniform1i(C.N!, 0);
      gl.bindTexture(gl.TEXTURE_2D, foto);
      gl.uniform3fv(C.D1!, fija.d);
      gl.uniform3fv(C.U1!, fija.u);
      gl.uniform3fv(C.F1!, fija.f);
      gl.uniform2f(C.H!, b.th, b.tv);
      gl.uniform1f(C.O!, off);
      gl.uniform1f(C.T!, t);
      gl.uniform1f(C.X!, 2 * lado - 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.useProgram(luz);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform3fv(L.E!, b.ojo);
      gl.uniform3fv(L.D!, b.d);
      gl.uniform3fv(L.U!, b.u);
      gl.uniform3fv(L.F!, b.f);
      gl.uniform2f(L.H!, b.th, b.tv);
      gl.uniform1f(L.O!, off);
      gl.uniform1f(L.T!, t);
      gl.uniform1f(L.X!, 2 * lado - 1);
      gl.uniform1f(L.P!, h / (2 * b.tv));
      gl.uniform1f(L.Q!, dpr);
      gl.uniform1f(L.I!, item);
      gl.uniform1f(L.S!, s.seccion);
      const atar = (buf: WebGLBuffer | null) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        const paso = CAMPOS * 4;
        for (const [i, n, o] of [
          [0, 3, 0],
          [1, 4, 12],
          [2, 4, 28],
        ] as const) {
          gl.enableVertexAttribArray(at[i]!);
          gl.vertexAttribPointer(at[i]!, n, gl.FLOAT, false, paso, o);
        }
      };
      atar(fijas);
      gl.uniform1f(L.W!, 1);
      gl.uniform1f(L.V!, v);
      gl.drawArrays(gl.POINTS, 0, mojadas);
      gl.uniform1f(L.W!, 0);
      gl.uniform1f(L.V!, v);
      gl.drawArrays(gl.POINTS, 0, total);
      gl.uniform1f(L.V!, 0);
      const n = trafico(t, suave(k), s.aviones, cola);
      gl.bindBuffer(gl.ARRAY_BUFFER, movibles);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, cola.subarray(0, n * CAMPOS));
      atar(movibles);
      gl.drawArrays(gl.POINTS, 0, n);
    };

    let raf = 0;
    let previo = performance.now();
    let lento = 0;
    let visible = true;
    const bucle = (ahora: number) => {
      raf = requestAnimationFrame(bucle);
      const real = Math.max(0, ahora - previo) / 1000;
      if (ligero && real < 0.03) return;
      previo = ahora;
      if (!visible || quieta.current) return;
      lento = real > (ligero ? 0.055 : 0.042) ? lento + 1 : Math.max(0, lento - 1);
      if (lento > 40 && q > 0.76) {
        q = Math.max(0.75, q * 0.8);
        lento = 0;
        medir();
      }
      cuadro(Math.min(0.05, real), Math.min(0.3, real));
    };
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
    });
    io.observe(el);
    const ro = new ResizeObserver(() => {
      medir();
      cuadro(0);
    });
    ro.observe(el);
    if (quieto) {
      pintar.current = () => cuadro(0);
      cuadro(0);
    } else raf = requestAnimationFrame(bucle);
    return () => {
      window.clearTimeout(espera);
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      pintar.current = null;
      window.setTimeout(() => {
        if (!el.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
      }, 0);
    };
  }, [ojo, ligero]);

  useEffect(() => {
    pintar.current?.();
  }, [estado]);

  return <canvas ref={ref} className={`mpm-layer ${className}`} aria-hidden="true" />;
}
