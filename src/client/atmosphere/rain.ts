/**
 * Rain atmosphere (WebGL refraction shader with Canvas 2D fallback).
 * Adapted from Lucas Bebber's Codrops rain effect — see THIRD_PARTY_NOTICES.md.
 * Pauses automatically when the tab is hidden and starts paused when
 * prefers-reduced-motion: reduce is active.
 */

interface PointerState {
  tx: number;
  ty: number;
  x: number;
  y: number;
}

interface Drop {
  x: number;
  y: number;
  r: number;
  spreadX: number;
  spreadY: number;
  momentum: number;
  momentumX: number;
  lastSpawn: number;
  nextSpawn: number;
  parent: Drop | null;
  isNew: boolean;
  killed: boolean;
  shrink: number;
}

interface FallbackDrop {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
  big: boolean;
  trail: Array<{ x: number; y: number }>;
}

const vpW = () => document.documentElement.clientWidth || window.innerWidth;
const vpH = () => document.documentElement.clientHeight || window.innerHeight;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const POINTER: PointerState = { tx: 0, ty: 0, x: 0, y: 0 };

let rainPaused = false;

export function isRainPaused(): boolean {
  return rainPaused;
}

export function setRainPaused(paused: boolean): void {
  rainPaused = paused;
  const btn = document.getElementById('pause');
  if (btn) {
    btn.textContent = paused ? 'Play rain' : 'Pause rain';
    btn.setAttribute('aria-pressed', String(paused));
  }
}

function startFallbackRain(cvs: HTMLCanvasElement): void {
  let target = cvs;
  let ctx = target.getContext('2d');
  if (!ctx && target.parentNode) {
    const fresh = document.createElement('canvas');
    fresh.id = target.id || 'leaves-canvas';
    fresh.setAttribute('aria-hidden', 'true');
    target.parentNode.replaceChild(fresh, target);
    target = fresh;
    ctx = target.getContext('2d');
  }
  if (!ctx) return;

  let W = vpW();
  let H = vpH();
  let dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  const resize = () => {
    W = vpW();
    H = vpH();
    dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    target.width = (W * dpr) | 0;
    target.height = (H * dpr) | 0;
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });

  const makeDrop = (randomY: boolean): FallbackDrop => {
    const big = Math.random() < 0.48;
    const r = big ? 4.6 + Math.random() * 5.4 : 1.6 + Math.random() * 2.1;
    return {
      x: Math.random() * W,
      y: randomY ? Math.random() * H : -28 - Math.random() * 90,
      r,
      vy: big ? 110 + Math.random() * 140 : 45 + Math.random() * 55,
      vx: (Math.random() - 0.5) * 4,
      alpha: big ? 0.68 + Math.random() * 0.25 : 0.35 + Math.random() * 0.25,
      big,
      trail: [],
    };
  };

  const count = W < 640 ? 48 : 90;
  const drops = Array.from({ length: count }, () => makeDrop(true));
  const mist = Array.from({ length: W < 640 ? 55 : 110 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: 0.7 + Math.random() * 1.4,
    a: 0.16 + Math.random() * 0.24,
  }));

  let last = performance.now();
  let visible = !document.hidden;

  function drawGlossyDrop(d: FallbackDrop) {
    if (!ctx) return;
    const rx = d.r * 0.78;
    const ry = d.r * 1.28;

    if (d.big && d.trail.length > 1) {
      for (let t = 0; t < d.trail.length; t++) {
        const pt = d.trail[t];
        const frac = (t + 1) / d.trail.length;
        ctx.save();
        ctx.globalAlpha = d.alpha * 0.26 * frac;
        ctx.fillStyle = 'rgba(190,220,242,0.55)';
        ctx.beginPath();
        ctx.ellipse(
          pt.x,
          pt.y,
          Math.max(0.7, rx * 0.26 * frac),
          Math.max(1.0, ry * 0.34 * frac),
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.globalAlpha = d.alpha;

    ctx.fillStyle = 'rgba(2, 4, 8, 0.42)';
    ctx.beginPath();
    ctx.ellipse(rx * 0.12, ry * 0.16, rx * 1.06, ry * 1.04, 0, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createLinearGradient(-rx, -ry, rx, ry);
    grad.addColorStop(0, 'rgba(14, 20, 28, 0.62)');
    grad.addColorStop(0.45, 'rgba(95, 130, 160, 0.18)');
    grad.addColorStop(0.82, 'rgba(210, 232, 250, 0.44)');
    grad.addColorStop(1, 'rgba(255, 240, 225, 0.56)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(220, 240, 255, 0.22)';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.beginPath();
    ctx.ellipse(-rx * 0.32, -ry * 0.38, Math.max(0.7, rx * 0.22), Math.max(0.9, ry * 0.15), -0.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function renderFrame(dt: number) {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    for (let m = 0; m < mist.length; m++) {
      const b = mist[m];
      if (!rainPaused) {
        b.y += b.r * 22 * dt;
        if (b.y > H + 4) {
          b.y = -4;
          b.x = Math.random() * W;
        }
      }
      ctx.fillStyle = 'rgba(215, 235, 252, ' + b.a + ')';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      if (!rainPaused) {
        if (d.big && Math.random() < 0.38) {
          d.trail.push({ x: d.x, y: d.y - d.r * 0.85 });
          if (d.trail.length > 8) d.trail.shift();
        }
        d.y += d.vy * dt;
        d.x += (d.vx + POINTER.x * 10) * dt;
        if (d.y > H + 32) {
          drops[i] = makeDrop(false);
        }
      }
      drawGlossyDrop(drops[i]);
    }
  }

  function tick(now: number) {
    if (!visible) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!rainPaused) {
      renderFrame(dt);
    }
    requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', () => {
    visible = !document.hidden;
    if (visible) {
      last = performance.now();
      requestAnimationFrame(tick);
    }
  });

  renderFrame(0);
  if (visible) requestAnimationFrame(tick);
}

export function startAtmosphere(): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  setRainPaused(reducedMotion);

  const pauseBtn = document.getElementById('pause');
  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      setRainPaused(!rainPaused);
    });
  }

  window.addEventListener(
    'pointermove',
    (e) => {
      POINTER.tx = (e.clientX / Math.max(1, vpW()) - 0.5) * 2;
      POINTER.ty = (e.clientY / Math.max(1, vpH()) - 0.5) * 2;
    },
    { passive: true }
  );

  const cvsEl = document.getElementById('leaves-canvas') as HTMLCanvasElement | null;
  const bgImg = document.querySelector('#bg-stage img') as HTMLImageElement | null;
  if (!cvsEl) return;
  const cvs: HTMLCanvasElement = cvsEl;

  const gl =
    (cvs.getContext('webgl', { alpha: false }) as WebGLRenderingContext | null) ||
    (cvs.getContext('experimental-webgl', { alpha: false }) as WebGLRenderingContext | null);
  if (!gl) {
    startFallbackRain(cvs);
    return;
  }

  const loadImg = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });

  const ensureBgLoaded = () =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      if (bgImg && bgImg.complete) {
        if (bgImg.naturalWidth > 0) resolve(bgImg);
        else reject(new Error('bg failed'));
        return;
      }
      if (bgImg) {
        bgImg.addEventListener('load', () => resolve(bgImg), { once: true });
        bgImg.addEventListener('error', () => reject(new Error('bg error')), { once: true });
      } else {
        reject(new Error('no bg'));
      }
    });

  Promise.all([loadImg('/images/drop-alpha.png'), loadImg('/images/drop-color.png'), ensureBgLoaded()])
    .then(([dropAlpha, dropColor, bg]) => {
      try {
        const makeCanvas = (w: number, h: number) => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          return c;
        };
        const random = (from?: number, to?: number, interp?: (v: number) => number) => {
          let f = from;
          let t = to;
          if (f == null) {
            f = 0;
            t = 1;
          } else if (t == null) {
            t = f;
            f = 0;
          }
          const d = t - f;
          return f + (interp ? interp(Math.random()) : Math.random()) * d;
        };
        const chance = (c: number) => Math.random() <= c;

        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        cvs.width = (vpW() * dpr) | 0;
        cvs.height = (vpH() * dpr) | 0;

        const minR = 8;
        const maxR = 26;
        const deltaR = maxR - minR;
        const maxDrops = 240;
        const rainCanvas = makeCanvas(cvs.width, cvs.height);
        const texCanvas = makeCanvas(cvs.width, cvs.height);
        const rCtx = rainCanvas.getContext('2d');
        const tCtx = texCanvas.getContext('2d');
        if (!rCtx || !tCtx) {
          startFallbackRain(cvs);
          return;
        }
        const rainCtx: CanvasRenderingContext2D = rCtx;
        const texCtx: CanvasRenderingContext2D = tCtx;

        const tmpC = makeCanvas(64, 64);
        const tmpCtx = tmpC.getContext('2d');
        if (!tmpCtx) {
          startFallbackRain(cvs);
          return;
        }

        const dropsGfx = Array.from({ length: 128 }, (_, i) => {
          const s = makeCanvas(64, 64);
          const sc = s.getContext('2d');
          const depth = Math.floor((i / 127) * 255);
          tmpCtx.clearRect(0, 0, 64, 64);
          tmpCtx.globalCompositeOperation = 'source-over';
          tmpCtx.drawImage(dropColor, 0, 0, 64, 64);
          tmpCtx.globalCompositeOperation = 'screen';
          tmpCtx.fillStyle = `rgba(0,0,${depth},1)`;
          tmpCtx.fillRect(0, 0, 64, 64);
          if (sc) {
            sc.globalCompositeOperation = 'source-over';
            sc.drawImage(dropAlpha, 0, 0, 64, 64);
            sc.globalCompositeOperation = 'source-in';
            sc.drawImage(tmpC, 0, 0, 64, 64);
          }
          return s;
        });

        const paintGfx = makeCanvas(128, 128);
        const pgCtx = paintGfx.getContext('2d');
        if (pgCtx) {
          pgCtx.fillStyle = '#000';
          pgCtx.beginPath();
          pgCtx.arc(64, 64, 64, 0, Math.PI * 2);
          pgCtx.fill();
        }

        const makeDrop = (opts: Partial<Drop> = {}): Drop => ({
          x: 0,
          y: 0,
          r: 0,
          spreadX: 0,
          spreadY: 0,
          momentum: 0,
          momentumX: 0,
          lastSpawn: 0,
          nextSpawn: 0,
          parent: null,
          isNew: true,
          killed: false,
          shrink: 0,
          ...opts,
        });

        const drawDrop = (ctx: CanvasRenderingContext2D, d: Drop) => {
          let a = Math.max(0, Math.min(1, ((d.r - minR) / deltaR) * 0.9));
          a *= 1 / (0.5 * (d.spreadX + d.spreadY) + 1);
          const idx = Math.floor(a * (dropsGfx.length - 1));
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(
            dropsGfx[idx],
            (d.x - d.r * (d.spreadX + 1)) * dpr,
            (d.y - 1.5 * d.r * (d.spreadY + 1)) * dpr,
            2 * d.r * (d.spreadX + 1) * dpr,
            2 * d.r * 1.5 * (d.spreadY + 1) * dpr
          );
        };

        const paintClear = (x: number, y: number, rad: number) => {
          texCtx.globalCompositeOperation = 'destination-out';
          texCtx.drawImage(paintGfx, (x - rad) * dpr, (y - rad) * dpr, 2 * rad * dpr, 3 * rad * dpr);
        };

        let drops: Drop[] = [];
        let drizzleCounter = 0;
        const drizzleRate = 28;
        const areaMul = () => ((cvs.width * cvs.height) / dpr) / 786432;

        const fgC = makeCanvas(512, 288);
        const fgCtx = fgC.getContext('2d');
        const bgC = makeCanvas(768, 432);
        const bgCtx = bgC.getContext('2d');
        if (!fgCtx || !bgCtx) {
          startFallbackRain(cvs);
          return;
        }
        fgCtx.drawImage(bg, 0, 0, fgC.width, fgC.height);
        bgCtx.filter = 'blur(3.5px) brightness(0.78)';
        bgCtx.drawImage(bg, 0, 0, bgC.width, bgC.height);

        const vsSrc =
          'precision mediump float; attribute vec2 a_position; attribute vec2 a_texCoord; uniform vec2 u_resolution; varying vec2 v_texCoord; varying vec2 v_resolution; void main(){ vec2 clip = ((a_position / u_resolution) * 2.0) - 1.0; gl_Position = vec4(clip * vec2(1.0,-1.0), 0.0, 1.0); v_texCoord = a_texCoord; v_resolution = u_resolution; }';
        const fsSrc =
          'precision mediump float; uniform sampler2D u_waterMap; uniform sampler2D u_textureFg; uniform sampler2D u_textureBg; varying vec2 v_texCoord; varying vec2 v_resolution; uniform vec2 u_parallax; uniform float u_textureRatio; uniform float u_minRefraction; uniform float u_refractionDelta; uniform float u_brightness; uniform float u_alphaMultiply; uniform float u_alphaSubtract; vec4 blend(vec4 bg,vec4 fg){ vec3 bgm=bg.rgb*bg.a; vec3 fgm=fg.rgb*fg.a; float ia=1.-fg.a; float a=(fg.a + bg.a * ia); vec3 rgb = a!=0. ? (fgm + bgm * ia) / a : vec3(0.); return vec4(rgb,a); } vec2 scaledTexCoord(){ float ratio=v_resolution.x/v_resolution.y; vec2 scale=vec2(1.); vec2 offset=vec2(0.); float rd=ratio-u_textureRatio; if(rd>=0.){ scale.y=1.+rd; offset.y=rd/2.; }else{ scale.x=1.-rd; offset.x=-rd/2.; } return (v_texCoord+offset)/scale; } vec2 pixel(){ return vec2(1.)/v_resolution; } vec2 parallax(float v){ return u_parallax*pixel()*v; } vec4 offset(float x,float y){ vec2 scale=vec2((v_resolution.x+40.)/v_resolution.x,(v_resolution.y+40.)/v_resolution.y); vec2 st=v_texCoord/scale; vec2 so=vec2((1.-(1./scale.x))/2.,(1.-(1./scale.y))/2.); return texture2D(u_waterMap,(st+so)+(pixel()*vec2(x,y))+parallax(20.)); } void main(){ vec4 c=offset(0.,0.); float d=c.b; float a=clamp(c.a*u_alphaMultiply-u_alphaSubtract,0.,1.); vec2 ref=(vec2(c.g,c.r)-0.5)*2.; vec2 tp=scaledTexCoord()+(pixel()*ref*(u_minRefraction+(d*u_refractionDelta)))+parallax(-15.); vec4 tex=texture2D(u_textureFg,tp); vec4 bg=texture2D(u_textureBg,scaledTexCoord()+parallax(5.)); vec4 fg=vec4(tex.rgb*u_brightness,a); gl_FragColor=blend(bg,fg); }';

        const compile = (type: number, src: string) => {
          const s = gl.createShader(type);
          if (!s) throw new Error('shader alloc failed');
          gl.shaderSource(s, src);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            throw new Error(gl.getShaderInfoLog(s) || 'shader compile failed');
          }
          return s;
        };

        const prog = gl.createProgram();
        if (!prog) throw new Error('program alloc failed');
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
        gl.linkProgram(prog);
        gl.useProgram(prog);

        const tcBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, tcBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
        const tcLoc = gl.getAttribLocation(prog, 'a_texCoord');
        gl.enableVertexAttribArray(tcLoc);
        gl.vertexAttribPointer(tcLoc, 2, gl.FLOAT, false, 0, 0);

        const posBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([0, 0, cvs.width, 0, 0, cvs.height, 0, cvs.height, cvs.width, 0, cvs.width, cvs.height]),
          gl.STATIC_DRAW
        );
        const posLoc = gl.getAttribLocation(prog, 'a_position');
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

        const makeTex = (img: TexImageSource, unit: number) => {
          const t = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          return t;
        };

        makeTex(rainCanvas, 0);
        makeTex(fgC, 1);
        makeTex(bgC, 2);

        const uResolution = gl.getUniformLocation(prog, 'u_resolution');
        gl.uniform1i(gl.getUniformLocation(prog, 'u_waterMap'), 0);
        gl.uniform1i(gl.getUniformLocation(prog, 'u_textureFg'), 1);
        gl.uniform1i(gl.getUniformLocation(prog, 'u_textureBg'), 2);
        gl.uniform2f(uResolution, cvs.width, cvs.height);
        gl.uniform1f(gl.getUniformLocation(prog, 'u_textureRatio'), bg.naturalWidth / Math.max(1, bg.naturalHeight));
        gl.uniform1f(gl.getUniformLocation(prog, 'u_minRefraction'), 190);
        gl.uniform1f(gl.getUniformLocation(prog, 'u_refractionDelta'), 420);
        gl.uniform1f(gl.getUniformLocation(prog, 'u_brightness'), 1.12);
        gl.uniform1f(gl.getUniformLocation(prog, 'u_alphaMultiply'), 10);
        gl.uniform1f(gl.getUniformLocation(prog, 'u_alphaSubtract'), 3);
        const uParallax = gl.getUniformLocation(prog, 'u_parallax');

        window.addEventListener(
          'resize',
          () => {
            if (!gl) return;
            const newW = Math.max(1, (vpW() * dpr) | 0);
            const newH = Math.max(1, (vpH() * dpr) | 0);
            if (newW === cvs.width && newH === cvs.height) return;
            cvs.width = newW;
            cvs.height = newH;
            rainCanvas.width = newW;
            rainCanvas.height = newH;
            texCanvas.width = newW;
            texCanvas.height = newH;
            gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
            gl.bufferData(
              gl.ARRAY_BUFFER,
              new Float32Array([0, 0, newW, 0, 0, newH, 0, newH, newW, 0, newW, newH]),
              gl.STATIC_DRAW
            );
            gl.uniform2f(uResolution, newW, newH);
            if (rainPaused) renderGL();
          },
          { passive: true }
        );

        for (let i = 0; i < 24; i++) {
          const r = random(minR, maxR, (v) => Math.pow(v, 2.2));
          drops.push(
            makeDrop({
              x: random(cvs.width / dpr),
              y: random(cvs.height / dpr),
              r,
              momentum: 1 + 0.3 * (r - minR),
              spreadX: 0.6,
              spreadY: 0.8,
            })
          );
        }
        for (let i = 0; i < 90; i++) {
          drawDrop(
            texCtx,
            makeDrop({
              x: random(cvs.width / dpr),
              y: random(cvs.height / dpr),
              r: random(1.8, 3.6),
            })
          );
        }

        let visible = !document.hidden;
        let lastTime = Date.now();

        function stepDrops(dt: number) {
          if (!rainCtx) return;
          rainCtx.clearRect(0, 0, cvs.width, cvs.height);
          const am = areaMul();
          drizzleCounter += drizzleRate * dt * am;
          while (drizzleCounter >= 1) {
            drizzleCounter--;
            drawDrop(
              texCtx,
              makeDrop({
                x: random(cvs.width / dpr),
                y: random(cvs.height / dpr),
                r: random(1.6, 3.4, (v) => v * v),
              })
            );
          }
          rainCtx.drawImage(texCanvas, 0, 0, cvs.width, cvs.height);

          const nextDrops: Drop[] = [];
          for (let r = 0; chance(0.45 * dt * am) && r < 3 * dt * am && drops.length + nextDrops.length < maxDrops; r++) {
            const rad = random(minR, maxR, (v) => Math.pow(v, 3));
            nextDrops.push(
              makeDrop({
                x: random(cvs.width / dpr),
                y: random(-0.08 * (cvs.height / dpr), 0.9 * (cvs.height / dpr)),
                r: rad,
                momentum: 1 + 0.3 * (rad - minR) + random(0.5),
                spreadX: 1.4,
                spreadY: 1.4,
              })
            );
          }

          drops.sort((a, b) => a.y * (cvs.width / dpr) + a.x - (b.y * (cvs.width / dpr) + b.x));
          for (let idx = 0; idx < drops.length; idx++) {
            const d = drops[idx];
            if (d.killed) continue;
            if (chance((d.r - minR) * (0.1 / deltaR) * dt)) d.momentum += random((d.r / maxR) * 3.8);
            if (d.r <= minR && chance(0.05 * dt)) d.shrink += 0.01;
            d.r -= d.shrink * dt;
            if (d.r <= 0) {
              d.killed = true;
              continue;
            }

            d.lastSpawn += d.momentum * dt;
            if (d.lastSpawn > d.nextSpawn && drops.length + nextDrops.length < maxDrops) {
              nextDrops.push(
                makeDrop({
                  x: d.x + 0.1 * random(-d.r, d.r),
                  y: d.y - 0.01 * d.r,
                  r: d.r * random(0.22, 0.44),
                  spreadY: 0.14 * d.momentum,
                  parent: d,
                })
              );
              d.r *= Math.pow(0.97, dt);
              d.lastSpawn = 0;
              d.nextSpawn = random(minR, maxR) - 2 * d.momentum + (maxR - d.r);
            }

            d.spreadX *= Math.pow(0.4, dt);
            d.spreadY *= Math.pow(0.7, dt);
            const moving = d.momentum > 0;
            if (moving) {
              d.y += d.momentum;
              d.x += d.momentumX;
              if (d.y > cvs.height / dpr + d.r) {
                d.killed = true;
                continue;
              }
            }
            if (moving || d.isNew) {
              for (let j = idx + 1; j < Math.min(idx + 50, drops.length); j++) {
                const o = drops[j];
                if (d !== o && d.r > o.r && d.parent !== o && o.parent !== d && !o.killed) {
                  const dx = o.x - d.x;
                  const dy = o.y - d.y;
                  if (Math.hypot(dx, dy) < (d.r + o.r) * (0.65 + d.momentum * 0.01 * dt)) {
                    const nr = Math.min(maxR, Math.sqrt(d.r * d.r + 0.8 * o.r * o.r));
                    d.r = nr;
                    d.momentumX += 0.1 * dx;
                    d.spreadX = 0;
                    d.spreadY = 0;
                    o.killed = true;
                    d.momentum = Math.max(d.momentum, Math.min(36, d.momentum + 0.04 * nr + 1));
                  }
                }
              }
            }
            d.isNew = false;
            d.momentum = Math.max(
              d.parent ? 0 : 1.6 + 0.2 * (d.r - minR),
              d.momentum - 0.1 * Math.max(1, 0.5 * minR - d.momentum) * dt
            );
            d.momentumX *= Math.pow(0.7, dt);
            if (!d.killed) {
              nextDrops.push(d);
              if (moving) paintClear(d.x, d.y, d.r * 0.45);
              drawDrop(rainCtx, d);
            }
          }
          drops = nextDrops;
        }

        function renderGL() {
          if (!gl) return;
          gl.viewport(0, 0, cvs.width, cvs.height);
          gl.uniform2f(uParallax, POINTER.x * 1.4, POINTER.y * 1.1);
          gl.activeTexture(gl.TEXTURE0);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, rainCanvas);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        function loop() {
          if (!visible) return;
          const now = Date.now();
          let dt = (now - lastTime) / ((1 / 30) * 1000);
          if (dt > 2) dt = 2;
          dt *= 0.85;
          lastTime = now;
          if (!rainPaused) {
            POINTER.x = lerp(POINTER.x, POINTER.tx, 0.08);
            POINTER.y = lerp(POINTER.y, POINTER.ty, 0.08);
            stepDrops(dt);
            renderGL();
          }
          requestAnimationFrame(loop);
        }

        document.addEventListener('visibilitychange', () => {
          visible = !document.hidden;
          if (visible) {
            lastTime = Date.now();
            requestAnimationFrame(loop);
          }
        });

        stepDrops(1);
        renderGL();
        if (visible) requestAnimationFrame(loop);
      } catch {
        startFallbackRain(cvs);
      }
    })
    .catch(() => startFallbackRain(cvs));
}
