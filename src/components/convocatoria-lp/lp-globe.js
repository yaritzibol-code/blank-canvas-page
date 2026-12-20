/* Globo de las landings de convocatoria: WebGL con texturas día/noche y rutas
   doradas desde MEX. Versión reducida de reference-motion.js (mismo shader y
   mismas rutas) sin drag ni parallax. globe(gl, fx, {day, night}) devuelve
   una función para detenerse y respeta prefers-reduced-motion en vivo. */
  var PLANE = "M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z";
  var RAD = 0.0174533;
  function mq() { return window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false, addEventListener: function () {}, removeEventListener: function () {} }; }
  function vec(lat, lon) { var a = lat * RAD, b = lon * RAD; return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)]; }

  function routes() {
    var hub = { lat: 19.43, lon: -99.13 };
    var dest = [
      { code: "MTY", lat: 25.69, lon: -100.32 }, { code: "GDL", lat: 20.67, lon: -103.35, left: true },
      { code: "CUN", lat: 21.16, lon: -86.85 }, { code: "LAX", lat: 34.05, lon: -118.24, left: true },
      { code: "JFK", lat: 40.71, lon: -74.0 }, { code: "YYZ", lat: 43.65, lon: -79.38 },
      { code: "IAH", lat: 29.76, lon: -95.37 }, { code: "BOG", lat: 4.71, lon: -74.07 },
      { code: "LIM", lat: -12.05, lon: -77.04 }, { code: "GRU", lat: -23.55, lon: -46.63 },
      { code: "MAD", lat: 40.42, lon: -3.7 }, { code: "YVR", lat: 49.28, lon: -123.12, left: true },
      { code: "HAV", lat: 23.11, lon: -82.37 }
    ];
    var h = vec(hub.lat, hub.lon);
    return { hv: h, list: dest.map(function (d, i) {
      var v = vec(d.lat, d.lon), dot = Math.max(-1, Math.min(1, h[0] * v[0] + h[1] * v[1] + h[2] * v[2])), om = Math.acos(dot), pts = [], N = 40;
      for (var s = 0; s <= N; s++) {
        var t = s / N, A = Math.sin((1 - t) * om) / Math.sin(om), B = Math.sin(t * om) / Math.sin(om), k = 1 + Math.sin(Math.PI * t) * Math.min(0.16, om * 0.16);
        pts.push([(A * h[0] + B * v[0]) * k, (A * h[1] + B * v[1]) * k, (A * h[2] + B * v[2]) * k]);
      }
      return { d: d, v: v, pts: pts, off: (i * 0.37) % 1, speed: 0.05 + (0.05 / Math.max(om, 0.15)) * 0.3, back: i % 3 === 1 };
    }) };
  }

  var FS = [
    "precision highp float;",
    "uniform vec2 uC;uniform float uR;uniform mat3 uM;uniform vec3 uSun;uniform float uHas;",
    "uniform sampler2D uDay;uniform sampler2D uNight;",
    "void main(){",
    " vec2 q=(gl_FragCoord.xy-uC)/uR;float d=length(q);vec3 atm=vec3(0.28,0.47,0.70);vec3 col=vec3(0.);float a=0.;",
    " if(d<1.){",
    "  vec3 n=vec3(q,sqrt(1.-d*d));vec3 w=uM*n;float lon=atan(w.x,w.z);float lat=asin(clamp(w.y,-1.,1.));",
    "  vec2 uv=vec2(lon/6.2831853+.5,.5-lat/3.14159265);float ndl=dot(n,uSun);float dayAmt=smoothstep(-.18,.32,ndl);vec3 c;",
    "  if(uHas>.5){vec3 day=texture2D(uDay,uv).rgb;vec3 night=texture2D(uNight,uv).rgb;float l=dot(day,vec3(.3,.59,.11));day=mix(day,vec3(l),.12);",
    "   vec3 lit=day*(.22+1.05*max(ndl,0.));vec3 h=normalize(uSun+vec3(0.,0.,1.));float oc=smoothstep(.12,.0,day.r-day.b+.08);",
    "   lit+=vec3(.9,.85,.7)*pow(max(dot(n,h),0.),60.)*.35*oc;vec3 lights=night*vec3(1.55,1.18,.72)*1.9;c=mix(lights+day*.035,lit,dayAmt);",
    "  }else{float gx=abs(fract(lon*5.7296)-.5);float gy=abs(fract(lat*5.7296)-.5);float line=1.-smoothstep(.0,.04,min(gx,gy));c=vec3(.04,.11,.22)+vec3(.28,.47,.70)*line*.55;}",
    "  c+=atm*pow(1.-n.z,3.2)*(.30+.95*dayAmt);col=c;a=1.-smoothstep(1.-2.5/uR,1.,d);",
    " }",
    " float halo=exp(-max(d-1.,0.)*34.)*.55*(.45+.55*smoothstep(-.6,.6,dot(normalize(vec3(q,0.)),uSun)));",
    " gl_FragColor=vec4(col*a+atm*halo*(1.-a),a+halo*(1.-a));",
    "}"
  ].join("\n");

  function globe(cv, fx, opts) {
    opts = opts || {};
    var gl = cv.getContext("webgl", { premultipliedAlpha: true, antialias: true, alpha: true });
    var media = mq(), reduced = media.matches, raf = 0, dead = false, t0 = performance.now();
    var u = {}, tex = {}, ready = 0, rt = routes(), path = new Path2D(PLANE);
    if (gl) {
      var mk = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      var pr = gl.createProgram();
      gl.attachShader(pr, mk(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"));
      gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) gl = null;
      else {
        gl.useProgram(pr);
        var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        var loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        ["uC", "uR", "uM", "uSun", "uHas", "uDay", "uNight"].forEach(function (k) { u[k] = gl.getUniformLocation(pr, k); });
        gl.uniform1i(u.uDay, 0); gl.uniform1i(u.uNight, 1);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        [["day", opts.day, 0], ["night", opts.night, 1]].forEach(function (e) {
          if (!e[1]) return;
          var im = new Image(); im.crossOrigin = "anonymous";
          im.onload = function () {
            if (dead || !gl) return;
            var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + e[2]); gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            tex[e[0]] = t; ready++; draw();
          };
          im.src = e[1];
        });
      }
    }
    var W = 0, H = 0, dpr = 1;
    function draw() {
      if (dead) return;
      var w = cv.clientWidth, h = cv.clientHeight;
      if (!w || !h) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w !== W || h !== H || cv.width !== Math.round(w * dpr)) {
        W = w; H = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
        if (fx) { fx.width = cv.width; fx.height = cv.height; }
      }
      var R = Math.min(w * 0.39, h * 0.95), cx = w / 2, cy = 26 + R;
      var t = (performance.now() - t0) / 1000;
      var sway = reduced ? 0 : Math.sin(t * 0.13) * 20;
      var lon0 = (-95 + sway) * RAD, lat0 = -30 * RAD;
      var cl = Math.cos(lon0), sl = Math.sin(lon0), ca = Math.cos(lat0), sa = Math.sin(lat0);
      var M = [cl, 0, -sl, -sa * sl, ca, -sa * cl, ca * sl, sa, ca * cl];
      if (gl) {
        gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(u.uC, cx * dpr, (h - cy) * dpr); gl.uniform1f(u.uR, R * dpr);
        gl.uniformMatrix3fv(u.uM, false, new Float32Array(M));
        var sx = -0.84, sy = 0.32, sz = 0.44, sn = Math.hypot(sx, sy, sz);
        gl.uniform3f(u.uSun, sx / sn, sy / sn, sz / sn);
        gl.uniform1f(u.uHas, ready === 2 ? 1 : 0);
        if (tex.day) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.day); }
        if (tex.night) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex.night); }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (!fx) return;
      var c = fx.getContext("2d"); if (!c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      var proj = function (p) {
        var x = M[0] * p[0] + M[1] * p[1] + M[2] * p[2], y = M[3] * p[0] + M[4] * p[1] + M[5] * p[2], z = M[6] * p[0] + M[7] * p[1] + M[8] * p[2];
        return { x: cx + x * R, y: cy - y * R, z: z, vis: z > 0 || x * x + y * y > 1.02, a: z > 0 ? Math.min(1, z / 0.3) : 0.35 };
      };
      var gold = "199,160,82";
      rt.list.forEach(function (r) {
        var P = r.pts.map(proj);
        c.save(); c.setLineDash([2, 5]); c.lineCap = "round"; c.lineWidth = 1.2;
        for (var s = 1; s < P.length; s++) {
          if (!P[s].vis || !P[s - 1].vis) continue;
          c.strokeStyle = "rgba(" + gold + "," + (0.75 * Math.min(P[s].a, P[s - 1].a)).toFixed(3) + ")";
          c.beginPath(); c.moveTo(P[s - 1].x, P[s - 1].y); c.lineTo(P[s].x, P[s].y); c.stroke();
        }
        c.restore();
        var tt = reduced ? 0.5 : (t * r.speed + r.off) % 1; if (r.back) tt = 1 - tt;
        var f = tt * (P.length - 1), i0 = Math.min(P.length - 2, Math.floor(f)), fr = f - i0, A = P[i0], B = P[i0 + 1];
        if (A.vis && B.vis) {
          c.save(); c.translate(A.x + (B.x - A.x) * fr, A.y + (B.y - A.y) * fr);
          c.rotate(Math.atan2(B.y - A.y, B.x - A.x) + (r.back ? Math.PI : 0) + Math.PI / 2);
          c.scale(0.62, 0.62); c.translate(-12, -12);
          c.shadowColor = "rgba(8,26,53,0.8)"; c.shadowBlur = 6;
          c.fillStyle = "rgba(255,255,255," + (0.95 * Math.min(A.a, B.a)).toFixed(3) + ")"; c.fill(path); c.restore();
        }
        var D = proj(r.v);
        if (D.z > 0.05) {
          c.fillStyle = "rgba(" + gold + "," + D.a.toFixed(3) + ")"; c.beginPath(); c.arc(D.x, D.y, 2.6, 0, 6.2832); c.fill();
          c.font = '500 10px "JetBrains Mono", monospace'; c.fillStyle = "rgba(255,255,255," + (0.8 * D.a).toFixed(3) + ")";
          c.textAlign = r.d.left ? "right" : "left"; c.fillText(r.d.code, D.x + (r.d.left ? -7 : 7), D.y + 3); c.textAlign = "left";
        }
      });
      var Hh = proj(rt.hv);
      if (Hh.z > 0.05) {
        var pu = reduced ? 0.5 : (t * 0.6) % 1;
        c.strokeStyle = "rgba(" + gold + "," + ((1 - pu) * 0.8 * Hh.a).toFixed(3) + ")"; c.lineWidth = 1.4;
        c.beginPath(); c.arc(Hh.x, Hh.y, 5 + pu * 18, 0, 6.2832); c.stroke();
        c.fillStyle = "rgba(" + gold + "," + Hh.a.toFixed(3) + ")"; c.beginPath(); c.arc(Hh.x, Hh.y, 4.5, 0, 6.2832); c.fill();
        c.fillStyle = "#081A35"; c.beginPath(); c.arc(Hh.x, Hh.y, 1.8, 0, 6.2832); c.fill();
        c.font = '600 11px "JetBrains Mono", monospace'; c.fillStyle = "rgba(255,255,255," + Hh.a.toFixed(3) + ")"; c.fillText("MEX", Hh.x + 10, Hh.y + 4);
      }
    }
    var last = 0;
    function loop(now) { if (dead) return; raf = requestAnimationFrame(loop); if (reduced || now - last < 33) return; last = now; draw(); }
    function onMq() { reduced = media.matches; draw(); }
    if (media.addEventListener) media.addEventListener("change", onMq);
    window.addEventListener("resize", draw);
    draw(); raf = requestAnimationFrame(loop);
    return function () { dead = true; cancelAnimationFrame(raf); window.removeEventListener("resize", draw); if (media.removeEventListener) media.removeEventListener("change", onMq); };
  }

export { globe };
