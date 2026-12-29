/*!
 * React Bits — https://reactbits.dev
 * Vanilla JS adaptations of selected components from DavidHDev/react-bits:
 *   Aurora, ShinyText, GradientText, SpotlightCard, ClickSpark.
 * License: MIT + Commons Clause v1.0 — Copyright (c) 2026 David Haz
 * https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md
 */
(function () {
  'use strict';

  const reduceMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const num = (value, fallback) => {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  /* ==========================================================
   * 1. AURORA — Backgrounds/Aurora
   * ========================================================== */
  const AURORA_VERTEX = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

  const AURORA_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uStops[5];
uniform int uStopCount;
uniform float uAmplitude;
uniform float uBlend;
uniform float uHeight;
uniform float uScale;
uniform float uGlow;
uniform float uBrightness;
uniform int uLayers;
uniform float uFlip;
uniform vec3 uPointer;
uniform float uReveal;
uniform float uOpacity;
uniform float uLightMode;
out vec4 outColor;

vec3 permute(vec3 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float smootherstep(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

vec3 oklabToLinear(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 ramp(float t) {
  float x = clamp(t, 0.0, 1.0) * float(uStopCount - 1);
  int i = int(min(floor(x), float(uStopCount - 2)));
  float f = x - float(i);
  f = f * f * (3.0 - 2.0 * f);
  vec3 lch = mix(uStops[i], uStops[i + 1], f);
  lch.x = mix(lch.x, min(lch.x, 0.7), uLightMode);
  return toSrgb(oklabToLinear(vec3(lch.x, lch.y * cos(lch.z), lch.y * sin(lch.z))));
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float y = 1.0 - frag.y / uResolution.y;
  y = mix(y, 1.0 - y, uFlip);
  float u = frag.x / uResolution.x;
  float X = (frag.x - uResolution.x * 0.5) / uResolution.y;
  float t = uTime;
  float reach = uPointer.z * exp(-pow((X - uPointer.x) / 0.38, 2.0));

  vec3 glow = vec3(0.0);
  float cover = 0.0;
  for (int k = 0; k < 3; k++) {
    if (k >= uLayers) break;
    float layer = float(k);
    float seed = layer * 13.7;
    float pace = t * (1.0 - layer * 0.18);
    float warp = snoise(vec2(X * 0.45 * uScale + pace * 0.02 + seed, pace * 0.05 + seed));
    float wave = snoise(vec2(X * 0.75 * uScale + warp * 0.35 - pace * 0.03 + seed, pace * 0.07 - seed)) * 0.72
      + snoise(vec2(X * 1.6 * uScale + warp * 0.5 + pace * 0.04 - seed, pace * 0.1 + seed * 0.5)) * 0.28;
    float hem = uHeight + layer * 0.07 + wave * 0.15 * uAmplitude;
    hem += reach * 0.08 * (layer < 0.5 ? 1.0 : 0.4);
    hem = mix(-0.25, hem, uReveal);

    float soft = (0.04 + uBlend * 0.16) * (1.0 + layer * 0.9);
    float rise = hem - y;
    float low = -soft - uGlow * 0.14;
    float high = 0.26 + soft * 0.6;
    float body = pow(smootherstep(low, high, rise), 1.5 + uGlow * 0.6);
    float lobes = 0.86 + 0.14 * snoise(vec2(X * 0.9 * uScale - pace * 0.025 + seed, y * 0.3 + pace * 0.04));
    float alpha = body * lobes * (layer < 0.5 ? 1.0 : 0.32 / layer);
    alpha = clamp(alpha * (1.0 + reach * 0.25 * smootherstep(0.9, 0.0, abs(y - hem))), 0.0, 1.0);

    vec3 tint = ramp(u + 0.05 * sin(pace * 0.08 + layer * 2.3) + layer * 0.1 + max(rise, 0.0) * 0.05);
    glow = 1.0 - (1.0 - glow) * (1.0 - tint * alpha);
    cover = 1.0 - (1.0 - cover) * (1.0 - alpha);
  }

  float fade = smootherstep(0.0, 0.7, uReveal) * uOpacity;
  float strength = clamp(uBrightness, 0.0, 2.0);
  glow *= fade * min(strength, 1.0);
  cover *= fade * min(strength, 1.0);
  glow = 1.0 - pow(1.0 - glow, vec3(max(strength, 1.0)));
  float dither = (hash(frag) - 0.5) / 255.0;

  if (uLightMode > 0.5) {
    vec3 tint = cover > 0.0001 ? glow / cover : vec3(0.0);
    cover *= smootherstep(0.0, 0.25, cover);
    float alpha = cover * 0.7;
    outColor = vec4(tint * alpha + dither, clamp(alpha + dither, 0.0, 1.0));
    return;
  }
  outColor = vec4(glow + dither, clamp(cover + dither, 0.0, 1.0));
}`;

  const toOklch = rgb => {
    const [r, g, b] = rgb.map(c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const lab = [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    ];
    return [lab[0], Math.hypot(lab[1], lab[2]), Math.atan2(lab[2], lab[1])];
  };

  const unwrapHues = stops => {
    const known = stops.findIndex(stop => stop[1] > 0.02);
    const anchor = known === -1 ? 0 : stops[known][2];
    let previous = anchor;
    return stops.map(stop => {
      let hue = stop[1] > 0.02 ? stop[2] : previous;
      while (hue - previous > Math.PI) hue -= Math.PI * 2;
      while (hue - previous < -Math.PI) hue += Math.PI * 2;
      previous = hue;
      return [stop[0], stop[1], hue];
    });
  };

  const compileShader = (gl, type, source) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  };

  const linkAurora = gl => {
    const vertex = compileShader(gl, gl.VERTEX_SHADER, AURORA_VERTEX);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, AURORA_FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    const uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
    }
    return { program, uniforms };
  };

  function initAurora(container, options) {
    const canvas = container.querySelector('.aurora-canvas');
    if (!canvas) return;

    const o = options || {};
    const rawStops = (Array.isArray(o.colorStops) ? o.colorStops : ['#5227FF', '#7cff67', '#5227FF'])
      .filter(Boolean)
      .map(String)
      .slice(0, 5);
    const s = {
      stops: rawStops.length >= 2 ? rawStops : rawStops.length === 1 ? [rawStops[0], rawStops[0]] : ['#5227FF', '#7cff67'],
      amplitude: Math.max(0, num(o.amplitude, 1)),
      blend: clamp(num(o.blend, 0.5), 0, 1),
      speed: num(o.speed, 1),
      time: o.time,
      height: clamp(num(o.height, 0.45), 0, 1),
      scale: Math.max(0.1, num(o.scale, 1)),
      glow: Math.max(0, num(o.glow, 0.6)),
      brightness: Math.max(0, num(o.brightness, 1)),
      layers: clamp(Math.round(num(o.layers, 1)), 1, 3),
      flip: o.direction === 'bottom' ? 1 : 0,
      mouseInteraction: o.mouseInteraction !== false,
      intro: o.intro !== false,
      opacity: clamp(num(o.opacity, 1), 0, 1),
      lightMode: !!o.lightMode,
      paused: !!o.paused,
      dpr: o.dpr
    };

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false
    });
    if (!gl) {
      canvas.style.display = 'none';
      return;
    }
    const program = linkAurora(gl);
    if (!program) {
      canvas.style.display = 'none';
      return;
    }
    const u = program.uniforms;

    const buffer = gl.createBuffer();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const cache = new Map();
    const parse = value => {
      if (cache.has(value)) return cache.get(value);
      let rgb = [1, 1, 1];
      if (probe) {
        probe.clearRect(0, 0, 1, 1);
        probe.fillStyle = '#ffffff';
        probe.fillStyle = value;
        probe.fillRect(0, 0, 1, 1);
        const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
        rgb = [r / 255, g / 255, b / 255];
      }
      cache.set(value, rgb);
      return rgb;
    };
    const palette = new Float32Array(5 * 3);

    const view = { width: 1, height: 1 };
    const pointer = { x: 0, y: 0, inside: false };
    const state = {
      clock: 0,
      px: 0,
      py: 0.5,
      reach: 0,
      reveal: s.intro && !reduceMotion ? 0 : 1
    };
    const INTRO_SECONDS = 2.4;
    let raf = 0;
    let last = 0;
    let visible = true;

    const render = () => {
      unwrapHues(s.stops.map(value => toOklch(parse(value)))).forEach((stop, index) => palette.set(stop, index * 3));
      const reveal = state.reveal;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program.program);
      gl.bindVertexArray(vao);
      gl.uniform2f(u.uResolution, canvas.width, canvas.height);
      gl.uniform1f(u.uTime, s.time !== undefined ? s.time * s.speed * 0.1 : state.clock);
      gl.uniform3fv(u.uStops, palette);
      gl.uniform1i(u.uStopCount, s.stops.length);
      gl.uniform1f(u.uAmplitude, s.amplitude);
      gl.uniform1f(u.uBlend, s.blend);
      gl.uniform1f(u.uHeight, s.height);
      gl.uniform1f(u.uScale, s.scale);
      gl.uniform1f(u.uGlow, s.glow);
      gl.uniform1f(u.uBrightness, s.brightness);
      gl.uniform1i(u.uLayers, s.layers);
      gl.uniform1f(u.uFlip, s.flip);
      gl.uniform3f(u.uPointer, state.px, state.py, state.reach);
      gl.uniform1f(u.uReveal, 1 - Math.pow(1 - reveal, 3));
      gl.uniform1f(u.uOpacity, s.opacity);
      gl.uniform1f(u.uLightMode, s.lightMode ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const frame = now => {
      raf = 0;
      if (!visible || document.hidden) return;
      const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
      last = now;
      if (s.paused) {
        state.reveal = 1;
        render();
        last = 0;
        return;
      }
      const motion = reduceMotion ? 0 : 1;
      state.clock += dt * s.speed * motion;
      const engaged = s.mouseInteraction && pointer.inside && !reduceMotion;
      const follow = 1 - Math.exp(-dt / 0.6);
      if (engaged) {
        const tx = (pointer.x - view.width / 2) / view.height;
        const ty = s.flip ? 1 - pointer.y / view.height : pointer.y / view.height;
        state.px += (tx - state.px) * follow;
        state.py += (ty - state.py) * follow;
      }
      state.reach += ((engaged ? 1 : 0) - state.reach) * (1 - Math.exp(-dt / (engaged ? 0.9 : 1.4)));
      if (!s.intro || reduceMotion) state.reveal = 1;
      else if (state.reveal < 1) state.reveal = Math.min(1, state.reveal + dt / INTRO_SECONDS);
      render();
      raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
    };

    const resize = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      const ratio = Math.min(s.dpr || window.devicePixelRatio || 1, 2);
      view.width = width;
      view.height = height;
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      render();
      wake();
    };

    const onPointerMove = event => {
      const rect = container.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      const wasInside = pointer.inside;
      pointer.inside = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
      if (pointer.inside && !wasInside) {
        state.px = (pointer.x - rect.width / 2) / Math.max(1, rect.height);
        state.py = s.flip ? 1 - pointer.y / Math.max(1, rect.height) : pointer.y / Math.max(1, rect.height);
      }
      if (!s.paused) wake();
    };

    const onPointerUp = event => {
      if (event.pointerType !== 'mouse') pointer.inside = false;
    };

    const onPointerLeave = () => {
      pointer.inside = false;
    };

    const onVisibility = () => {
      last = 0;
      wake();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible) {
        last = 0;
        wake();
      }
    });
    intersection.observe(container);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);
    resize();
  }

  /* ==========================================================
   * 2. SHINY TEXT — TextAnimations/ShinyText
   * ========================================================== */
  const SHINE_EASINGS = {
    linear: t => t,
    smooth: t => 0.5 - Math.cos(Math.PI * t) / 2,
    snappy: t => (t < 0.5 ? 16 * Math.pow(t, 5) : 1 - Math.pow(-2 * t + 2, 5) / 2)
  };
  const SHINE_FALLOFF = [0, 0.2, 0.4, 0.6, 0.8, 1];
  let shinePaint = null;

  const parseShineColor = value => {
    if (!shinePaint) shinePaint = document.createElement('canvas').getContext('2d');
    if (!shinePaint) return null;
    shinePaint.fillStyle = '#000000';
    shinePaint.fillStyle = value;
    const resolved = String(shinePaint.fillStyle);
    if (resolved.startsWith('#')) {
      return [1, 3, 5].map(i => parseInt(resolved.slice(i, i + 2), 16)).concat(1);
    }
    const parts = resolved.match(/[\d.]+/g);
    if (!parts || parts.length < 3) return null;
    return [Number(parts[0]), Number(parts[1]), Number(parts[2]), parts.length > 3 ? Number(parts[3]) : 1];
  };

  const blendShine = (from, to, amount) => {
    const channel = (a, b) =>
      Math.round(Math.pow(Math.pow(a / 255, 2.2) * (1 - amount) + Math.pow(b / 255, 2.2) * amount, 1 / 2.2) * 255);
    const alpha = from[3] * (1 - amount) + to[3] * amount;
    if (alpha <= 0) return 'rgba(0, 0, 0, 0)';
    const weigh = (a, b) => (a * from[3] * (1 - amount) + b * to[3] * amount) / alpha;
    const r = from[3] === to[3] ? channel(from[0], to[0]) : Math.round(weigh(from[0], to[0]));
    const g = from[3] === to[3] ? channel(from[1], to[1]) : Math.round(weigh(from[1], to[1]));
    const b = from[3] === to[3] ? channel(from[2], to[2]) : Math.round(weigh(from[2], to[2]));
    return `rgba(${r}, ${g}, ${b}, ${Math.round(alpha * 1000) / 1000})`;
  };

  function initShinyText(root) {
    const d = root.dataset;
    const s = {
      color: d.color || '#b5b5b5',
      shineColor: d.shineColor || '#ffffff',
      speed: Math.max(0.1, num(d.speed, 2)),
      delay: Math.max(0, num(d.delay, 0)),
      angle: num(d.angle, 120),
      shineWidth: clamp(num(d.shineWidth, 40), 2, 200),
      softness: clamp(num(d.softness, 0.8), 0, 1),
      bands: clamp(Math.round(num(d.bands, 1)), 1, 3),
      glow: clamp(num(d.glow, 0), 0, 1),
      sign: d.direction === 'right' ? 1 : -1,
      ease: SHINE_EASINGS[d.easing] || SHINE_EASINGS.smooth,
      yoyo: d.yoyo === 'true',
      disabled: d.disabled === 'true' || reduceMotion
    };

    let glowEl = null;
    if (s.glow > 0) {
      const text = root.textContent;
      glowEl = document.createElement('span');
      glowEl.className = 'shiny-text__glow';
      glowEl.setAttribute('aria-hidden', 'true');
      glowEl.textContent = text;
      root.appendChild(glowEl);
    }

    const state = {
      pos: null,
      phase: 'idle',
      from: 0,
      to: 0,
      start: 0,
      duration: 1,
      resume: 0,
      flip: false,
      visible: true,
      seen: false,
      colors: ''
    };
    let base = null;
    let shine = null;
    let clear = null;
    let raf = 0;
    let timer = 0;
    let last = 0;
    let alive = true;

    const extent = () => s.shineWidth / 2 + (s.bands - 1) * s.shineWidth * 1.3 + 2;
    const entry = () => (s.sign > 0 ? -extent() : 100 + extent());
    const exit = () => (s.sign > 0 ? 100 + extent() : -extent());

    const gradient = (pos, fill) => {
      const half = s.shineWidth / 2;
      const core = half * (1 - s.softness);
      const fade = half - core;
      const stops = [];
      for (let band = 0; band < s.bands; band++) {
        const center = pos - s.sign * band * s.shineWidth * 1.3;
        const strength = 1 - band * 0.28;
        for (const side of [-1, 1]) {
          for (const f of SHINE_FALLOFF) {
            const at = center + side * (core + fade * (1 - f));
            const amount = f * f * (3 - 2 * f) * strength;
            stops.push([at, amount]);
          }
        }
      }
      stops.sort((a, b) => a[0] - b[0]);
      const list = stops.map(([at, amount]) => `${blendShine(fill, shine, amount)} ${at.toFixed(2)}%`);
      return `linear-gradient(${s.angle}deg, ${blendShine(fill, shine, 0)} 0%, ${list.join(', ')}, ${blendShine(fill, shine, 0)} 100%)`;
    };

    const draw = () => {
      const key = `${s.color}|${s.shineColor}`;
      if (key !== state.colors) {
        state.colors = key;
        base = parseShineColor(s.color);
        shine = parseShineColor(s.shineColor);
        clear = shine ? [shine[0], shine[1], shine[2], 0] : null;
      }
      if (!base || !shine) {
        root.style.backgroundImage = `linear-gradient(${s.color}, ${s.color})`;
        return;
      }
      if (state.pos === null || s.disabled) {
        root.style.backgroundImage = `linear-gradient(${s.color}, ${s.color})`;
        if (glowEl) glowEl.style.backgroundImage = 'none';
        return;
      }
      root.style.backgroundImage = gradient(state.pos, base);
      if (glowEl) {
        glowEl.style.backgroundImage = gradient(state.pos, clear);
        glowEl.style.opacity = String(s.glow);
      }
    };

    const sweep = (from, to, now) => {
      const span = Math.abs(exit() - entry()) || 1;
      state.phase = 'sweep';
      state.from = from;
      state.to = to;
      state.start = now;
      state.duration = s.speed * 1000 * Math.max(0.15, Math.abs(to - from) / span);
    };

    const wake = () => {
      if (raf || !alive) return;
      window.clearTimeout(timer);
      timer = 0;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const tick = now => {
      raf = 0;
      if (!alive) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (s.disabled) {
        state.pos = null;
        state.phase = 'idle';
        draw();
        return;
      }
      if (state.phase === 'sweep') {
        const t = clamp((now - state.start) / state.duration, 0, 1);
        state.pos = state.from + (state.to - state.from) * s.ease(t);
        draw();
        if (t < 1) {
          raf = requestAnimationFrame(tick);
          return;
        }
        if (reduceMotion) {
          state.phase = 'idle';
          state.pos = null;
          draw();
          return;
        }
        state.phase = 'wait';
        state.resume = now + s.delay * 1000;
      }
      if (state.phase === 'wait') {
        if (!state.visible) return;
        if (now < state.resume) {
          window.clearTimeout(timer);
          timer = window.setTimeout(wake, state.resume - now);
          return;
        }
        if (s.yoyo) {
          state.flip = !state.flip;
          sweep(state.flip ? exit() : entry(), state.flip ? entry() : exit(), now);
        } else {
          sweep(entry(), exit(), now);
        }
        raf = requestAnimationFrame(tick);
        return;
      }
      if (state.phase === 'idle' && !reduceMotion && state.visible) {
        state.flip = false;
        sweep(entry(), exit(), now);
        raf = requestAnimationFrame(tick);
      }
    };

    const observer = new IntersectionObserver(entries => {
      state.visible = entries.some(item => item.isIntersecting);
      if (!state.visible) return;
      if (!state.seen && !reduceMotion && !s.disabled) {
        state.seen = true;
        sweep(entry(), exit(), performance.now());
      }
      wake();
    });
    observer.observe(root);

    draw();
    wake();
  }

  /* ==========================================================
   * 3. GRADIENT TEXT — TextAnimations/GradientText
   * ========================================================== */
  function initGradientText(root) {
    const d = root.dataset;
    const colors = (d.colors || '#5227FF,#FF9FFC,#B497CF')
      .split(',')
      .map(value => value.trim())
      .filter(Boolean);
    const list = colors.length > 1 ? colors : [colors[0] || '#ffffff', colors[0] || '#ffffff'];
    const s = {
      colors: list,
      speed: Math.max(0.2, num(d.speed, 8)),
      angle: num(d.angle, 90),
      scale: clamp(num(d.scale, 3), 1, 6),
      yoyo: d.yoyo !== 'false'
    };
    const loop = [...list, list[0]];
    root.style.setProperty('--gt-border', `${num(d.borderWidth, 1.5)}px`);
    root.style.setProperty('--gt-glow', String(clamp(num(d.glow, 0), 0, 1)));

    const state = { time: 0, visible: true };
    let raf = 0;
    let last = 0;
    let alive = true;
    let observer = null;

    const paint = () => {
      const cycle = state.time / s.speed;
      const period = 100 * s.scale;
      let offset;
      if (s.yoyo) {
        const swing = cycle % 2;
        const t = swing < 1 ? swing : 2 - swing;
        offset = (0.5 - Math.cos(Math.PI * t) / 2) * (period - 100);
      } else {
        offset = (cycle % 1) * period;
      }
      const stops = loop.map((color, i) => `${color} ${((i / (loop.length - 1)) * period - offset).toFixed(2)}%`);
      root.style.setProperty('--gt-gradient', `repeating-linear-gradient(${s.angle}deg, ${stops.join(', ')})`);
    };

    const tick = now => {
      raf = 0;
      if (!alive) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (!reduceMotion) state.time += dt;
      paint();
      if (state.visible && !reduceMotion) raf = requestAnimationFrame(tick);
    };

    const wake = () => {
      if (!raf && alive && !reduceMotion) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    paint();
    if (!reduceMotion) {
      observer = new IntersectionObserver(entries => {
        state.visible = entries.some(entry => entry.isIntersecting);
        if (state.visible) wake();
      });
      observer.observe(root);
      wake();
    }
  }

  /* ==========================================================
   * 4. SPOTLIGHT CARD — Components/SpotlightCard
   * ========================================================== */
  const SPOTLIGHT_NOISE =
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

  const spotlightFalloff = (color, softness) => {
    const soft = clamp(softness, 0, 1);
    const core = Math.pow(1 - soft, 1.5) * 0.85;
    const stop = (alpha, at) =>
      `color-mix(in srgb, ${color} ${(alpha * 100).toFixed(2)}%, transparent) ${(at * 100).toFixed(2)}%`;
    const list = [stop(1, 0)];
    for (let i = 0; i <= 14; i++) {
      const t = core + ((1 - core) * i) / 14;
      const g = (t - core) / (1 - core);
      const smooth = 1 - g * g * (3 - 2 * g);
      const glow = Math.exp(-4.6 * g * g) * (1 - Math.pow(g, 6));
      list.push(stop(smooth + (glow - smooth) * soft, t));
    }
    return list.join(', ');
  };

  function initSpotlightCard(root, options) {
    const o = Object.assign(
      {
        color: '#74c69d',
        intensity: 0.16,
        spotlightSize: 260,
        softness: 0.7,
        borderGlow: 0.7,
        proximity: 70,
        smoothing: 0.3,
        ambient: true,
        flare: true,
        grain: 0.045
      },
      options || {}
    );
    const s = {
      fill: spotlightFalloff(o.color, o.softness),
      edge: spotlightFalloff(o.color, 1),
      size: Math.max(20, o.spotlightSize),
      intensity: clamp(o.intensity, 0, 1),
      borderGlow: clamp(o.borderGlow, 0, 1),
      proximity: Math.max(0, o.proximity),
      smoothing: clamp(o.smoothing, 0, 1),
      ambient: !!o.ambient && !reduceMotion,
      flare: !!o.flare,
      grain: clamp(o.grain, 0, 1)
    };

    const makeSpan = className => {
      const el = document.createElement('span');
      el.className = className;
      el.setAttribute('aria-hidden', 'true');
      return el;
    };
    const light = makeSpan('spotlight-card__light');
    const grain = makeSpan('spotlight-card__grain');
    grain.style.backgroundImage = SPOTLIGHT_NOISE;
    const border = makeSpan('spotlight-card__border');
    const edge = makeSpan('spotlight-card__edge');
    root.classList.add('rb-spotlight');
    root.append(light, grain, border, edge);

    const state = { x: 0, y: 0, presence: 0, flare: 0, time: Math.random() * 60, pressed: false, visible: false };
    const pointer = { x: 0, y: 0, active: false };
    const drawn = { light: '', edge: '', noise: '' };
    let focus = null;
    let raf = 0;
    let last = 0;
    let alive = true;

    const gradient = (size, x, y, stops) =>
      `radial-gradient(circle ${size.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px, ${stops})`;

    const paint = () => {
      const size = s.size * (1 + 0.2 * state.flare);
      const boost = 1 + 0.7 * state.flare;
      const fill = gradient(size, state.x, state.y, s.fill);
      const rim = gradient(size * 0.6, state.x, state.y, s.edge);
      if (fill !== drawn.light) {
        drawn.light = fill;
        light.style.background = fill;
      }
      if (rim !== drawn.edge) {
        drawn.edge = rim;
        edge.style.background = rim;
      }
      light.style.opacity = String(Math.min(1, state.presence * s.intensity * boost));
      edge.style.opacity = String(Math.min(1, state.presence * s.borderGlow * boost));
      const grainy = s.grain > 0 ? gradient(size, state.x, state.y, '#000 0%, transparent 100%') : 'none';
      if (grainy !== drawn.noise) {
        drawn.noise = grainy;
        grain.style.webkitMaskImage = grainy;
        grain.style.maskImage = grainy;
      }
      grain.style.opacity = String(state.presence * s.grain);
    };

    const tick = now => {
      raf = 0;
      if (!alive) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const rect = root.getBoundingClientRect();
      let tx = state.x;
      let ty = state.y;
      let target = 0;
      if (focus && root.contains(focus)) {
        const box = focus.getBoundingClientRect();
        tx = box.left + box.width / 2 - rect.left;
        ty = box.top + box.height / 2 - rect.top;
        target = 1;
      } else if (pointer.active) {
        tx = pointer.x - rect.left;
        ty = pointer.y - rect.top;
        const gap = Math.hypot(Math.max(0, -tx, tx - rect.width), Math.max(0, -ty, ty - rect.height));
        if (gap === 0) target = 1;
        else if (s.proximity > 0) target = Math.pow(Math.max(0, 1 - gap / s.proximity), 2);
      }
      if (target < 0.6 && s.ambient && state.visible) {
        state.time += dt;
        const drift = 0.6 - target;
        tx += (rect.width * (0.5 + 0.34 * Math.sin(state.time * 0.43)) - tx) * (drift / 0.6);
        ty += (rect.height * (0.5 + 0.3 * Math.sin(state.time * 0.61 + 1.3)) - ty) * (drift / 0.6);
        target = 0.6;
      }
      if (state.presence < 0.02 && target > 0 && !s.ambient) {
        state.x = tx;
        state.y = ty;
      }
      const follow = reduceMotion || s.smoothing === 0 ? 1 : 1 - Math.exp(-dt / (0.015 + s.smoothing * 0.22));
      state.x += (tx - state.x) * follow;
      state.y += (ty - state.y) * follow;
      const fade = reduceMotion ? 1 : 1 - Math.exp(-dt / (target > state.presence ? 0.1 : 0.32));
      state.presence += (target - state.presence) * fade;
      if (Math.abs(target - state.presence) < 0.002) state.presence = target;
      const press = state.pressed && s.flare && !reduceMotion ? 1 : 0;
      state.flare += (press - state.flare) * (1 - Math.exp(-dt / (press ? 0.05 : 0.28)));
      if (Math.abs(press - state.flare) < 0.002) state.flare = press;
      paint();
      const moving = Math.abs(tx - state.x) > 0.1 || Math.abs(ty - state.y) > 0.1;
      const settled = !moving && state.presence === target && state.flare === press;
      if (!settled || (s.ambient && state.visible)) raf = requestAnimationFrame(tick);
    };

    const wake = () => {
      if (raf || !alive) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const onMove = event => {
      if (!state.visible) return;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.active = true;
      if (state.presence > 0 || s.proximity > 0 || root.contains(event.target)) wake();
    };
    const onOut = event => {
      if (event.relatedTarget) return;
      pointer.active = false;
      wake();
    };
    const onDown = event => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.active = true;
      state.pressed = true;
      wake();
    };
    const onUp = event => {
      if (event.pointerType !== 'mouse') pointer.active = false;
      if (!state.pressed && event.pointerType === 'mouse') return;
      state.pressed = false;
      wake();
    };
    const onFocusIn = event => {
      if (!(event.target instanceof Element) || !event.target.matches(':focus-visible')) return;
      focus = event.target;
      wake();
    };
    const onFocusOut = event => {
      if (root.contains(event.relatedTarget)) return;
      focus = null;
      wake();
    };
    const onScroll = () => {
      if (pointer.active || state.presence > 0) wake();
    };

    const observer = new IntersectionObserver(entries => {
      state.visible = entries.some(entry => entry.isIntersecting);
      if (state.visible) wake();
    });
    observer.observe(root);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    document.addEventListener('pointerout', onOut);
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('focusin', onFocusIn);
    root.addEventListener('focusout', onFocusOut);
  }

  /* ==========================================================
   * 5. CLICK SPARK — Animations/ClickSpark
   * ========================================================== */
  const SPARK_EASINGS = {
    linear: t => t,
    'ease-in': t => t * t,
    'ease-out': t => 1 - Math.pow(1 - t, 3),
    'ease-in-out': t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    spring: t => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2)
  };
  const SPARK_GRAVITY = 500;
  const SPARK_REDUCED_MS = 320;
  const SPARK_MAX_BURSTS = 32;

  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const starPath = (ctx, x, y, radius, rotation) => {
    const pinch = radius * 0.16;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(rotation) * radius, y + Math.sin(rotation) * radius);
    for (let i = 1; i <= 4; i++) {
      const a = rotation + (i * Math.PI) / 2;
      const mid = a - Math.PI / 4;
      ctx.quadraticCurveTo(
        x + Math.cos(mid) * pinch,
        y + Math.sin(mid) * pinch,
        x + Math.cos(a) * radius,
        y + Math.sin(a) * radius
      );
    }
    ctx.closePath();
  };

  const sparkChannels = (ctx, color) => {
    ctx.fillStyle = color;
    const normal = String(ctx.fillStyle);
    const hex = /^#([0-9a-f]{6})$/i.exec(normal);
    if (hex) {
      const value = parseInt(hex[1], 16);
      return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
    }
    const rgb = /^rgba?\(([^)]+)\)$/i.exec(normal);
    if (rgb) {
      return rgb[1]
        .split(',')
        .slice(0, 3)
        .map(part => parseFloat(part));
    }
    return [0, 0, 0];
  };

  function initClickSpark(options) {
    const o = Object.assign(
      {
        sparkColor: ['#74c69d', '#b7efc5', '#52b788'],
        sparkSize: 13,
        sparkRadius: 28,
        sparkCount: 10,
        sparkWidth: 1.8,
        duration: 480,
        easing: 'ease-out',
        extraScale: 1,
        shape: 'line',
        randomness: 0.25,
        gravity: 0.35,
        spread: 360,
        direction: 0,
        glow: 0.5,
        ring: false
      },
      options || {}
    );
    const s = {
      colors: (Array.isArray(o.sparkColor) ? o.sparkColor : [o.sparkColor]).filter(Boolean),
      size: Math.max(0, o.sparkSize),
      radius: Math.max(0, o.sparkRadius) * Math.max(0, o.extraScale),
      count: clamp(Math.round(o.sparkCount), 1, 64),
      width: Math.max(0.5, o.sparkWidth),
      duration: Math.max(60, o.duration),
      ease: SPARK_EASINGS[o.easing] || SPARK_EASINGS['ease-out'],
      shape: ['line', 'streak', 'dot', 'star'].includes(o.shape) ? o.shape : 'line',
      randomness: clamp(o.randomness, 0, 1),
      gravity: Math.max(0, o.gravity),
      spread: clamp(o.spread, 0, 360),
      direction: o.direction,
      glow: clamp(o.glow, 0, 1),
      ring: !!o.ring
    };
    if (!s.colors.length) s.colors = ['#ffffff'];

    const layer = document.createElement('div');
    layer.className = 'rb-click-spark-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);

    const bursts = [];
    let raf = 0;
    let lastPress = { time: -1e9, x: 0, y: 0 };

    const drop = (settings, seconds) => 0.5 * settings.gravity * SPARK_GRAVITY * seconds * seconds;

    const position = (burst, spark, distance, seconds) => [
      burst.x + Math.cos(spark.angle) * distance,
      burst.y + Math.sin(spark.angle) * distance + drop(burst.settings, seconds)
    ];

    const drawSpark = (ctx, burst, spark, elapsed) => {
      const b = burst.settings;
      const life = reduceMotion ? SPARK_REDUCED_MS : b.duration * spark.life;
      const p = elapsed / life;
      if (p >= 1) return false;
      const e = reduceMotion ? 0.55 : b.ease(clamp(p, 0, 1));
      const seconds = reduceMotion ? 0 : elapsed / 1000;
      const distance = b.radius * spark.reach * e;
      const width = b.width * spark.scale;
      const fade = reduceMotion ? 1 - p : 1 - smoothstep(b.shape === 'line' ? 0.55 : 0.7, 1, p);
      if (fade <= 0) return true;
      ctx.strokeStyle = spark.color;
      ctx.fillStyle = spark.color;

      if (b.shape === 'line') {
        const length = b.size * spark.scale * (reduceMotion ? 0.5 : Math.pow(1 - p, 1.6));
        const [x1, y1] = position(burst, spark, distance, seconds);
        const [x2, y2] = position(burst, spark, distance + Math.max(0.01, length), seconds);
        ctx.lineCap = 'round';
        if (spark.glow > 0) {
          ctx.globalAlpha = fade * 0.14 * spark.glow;
          ctx.lineWidth = width * 4.5;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.globalAlpha = fade;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        return true;
      }

      if (b.shape === 'streak') {
        const lag = reduceMotion ? 0 : Math.min(elapsed, 70 + b.size * 4 * spark.scale);
        const back = reduceMotion ? 0.4 : b.ease(clamp((elapsed - lag) / life, 0, 1));
        const [hx, hy] = position(burst, spark, distance, seconds);
        const [tx, ty] = position(burst, spark, b.radius * spark.reach * back, Math.max(0, seconds - lag / 1000));
        const dx = hx - tx;
        const dy = hy - ty;
        const length = Math.hypot(dx, dy) || 1;
        const nx = (-dy / length) * width * 0.5;
        const ny = (dx / length) * width * 0.5;
        const paint = (spreadWidth, alpha) => {
          const grad = ctx.createLinearGradient(tx, ty, hx, hy);
          grad.addColorStop(0, spark.clear);
          grad.addColorStop(1, spark.color);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(hx + nx * spreadWidth, hy + ny * spreadWidth);
          ctx.lineTo(hx - nx * spreadWidth, hy - ny * spreadWidth);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = spark.color;
          ctx.beginPath();
          ctx.arc(hx, hy, width * 0.5 * spreadWidth, 0, Math.PI * 2);
          ctx.fill();
        };
        if (spark.glow > 0) paint(3.2, fade * 0.16 * spark.glow);
        paint(1, fade);
        return true;
      }

      if (b.shape === 'dot') {
        const [x, y] = position(burst, spark, distance, seconds);
        const radius = width * 1.25 * (1 - 0.5 * e);
        if (spark.glow > 0) {
          ctx.globalAlpha = fade * 0.18 * spark.glow;
          ctx.beginPath();
          ctx.arc(x, y, radius * 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = fade;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        return true;
      }

      const [x, y] = position(burst, spark, distance, seconds);
      const twinkle = reduceMotion ? 1 - p : Math.pow(Math.sin(Math.PI * clamp(p * 1.1, 0, 1)), 0.7);
      const radius = b.size * 0.6 * spark.scale * twinkle;
      const rotation = spark.angle + spark.spin * p * Math.PI * 0.5;
      if (radius <= 0.05) return true;
      if (spark.glow > 0) {
        ctx.globalAlpha = fade * 0.2 * spark.glow;
        ctx.beginPath();
        ctx.arc(x, y, radius * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = fade;
      starPath(ctx, x, y, radius, rotation);
      ctx.fill();
      return true;
    };

    const drawRing = (ctx, burst, elapsed) => {
      const b = burst.settings;
      const life = reduceMotion ? SPARK_REDUCED_MS : b.duration * 0.8;
      const p = elapsed / life;
      if (p >= 1) return false;
      const radius = 2 + b.radius * 0.6 * (reduceMotion ? 0.6 : SPARK_EASINGS['ease-out'](p));
      ctx.globalAlpha = Math.pow(1 - p, 2) * 0.7;
      ctx.strokeStyle = (burst.sparks[0] && burst.sparks[0].color) || b.colors[0];
      ctx.lineWidth = Math.max(0.5, b.width * (1 - p) * 0.9);
      ctx.beginPath();
      ctx.arc(burst.x, burst.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    };

    const remove = burst => {
      burst.canvas.remove();
      const index = bursts.indexOf(burst);
      if (index >= 0) bursts.splice(index, 1);
    };

    const frame = now => {
      raf = 0;
      for (const burst of [...bursts]) {
        const elapsed = now - burst.start;
        const ctx = burst.ctx;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, burst.canvas.width, burst.canvas.height);
        ctx.setTransform(burst.ratio, 0, 0, burst.ratio, -burst.left * burst.ratio, -burst.top * burst.ratio);
        let alive = false;
        if (burst.settings.ring && drawRing(ctx, burst, elapsed)) alive = true;
        for (const spark of burst.sparks) {
          if (drawSpark(ctx, burst, spark, elapsed)) alive = true;
        }
        ctx.globalAlpha = 1;
        if (!alive) remove(burst);
      }
      if (bursts.length) raf = requestAnimationFrame(frame);
    };

    const spawn = (clientX, clientY) => {
      const offset = Math.floor(Math.random() * s.colors.length);
      const full = s.spread >= 359.5;
      const arc = (s.spread * Math.PI) / 180;
      const heading = ((s.direction - 90) * Math.PI) / 180;
      const step = full ? (Math.PI * 2) / s.count : s.count > 1 ? arc / (s.count - 1) : 0;
      const sparks = Array.from({ length: s.count }, (_, i) => {
        const base = full ? heading + step * i : s.count > 1 ? heading - arc / 2 + step * i : heading;
        const jitter = (Math.random() - 0.5) * s.randomness;
        return {
          angle: base + jitter * (step || arc || 1) * 0.9,
          reach: 1 + (Math.random() - 0.5) * 0.7 * s.randomness,
          scale: 1 + (Math.random() - 0.5) * 0.8 * s.randomness,
          life: 1 + (Math.random() - 0.5) * 0.5 * s.randomness,
          spin: Math.random() - 0.5,
          color: s.colors[(i + offset) % s.colors.length],
          clear: '',
          glow: 0
        };
      });
      const longest = s.duration * (1 + 0.25 * s.randomness);
      const fall = drop(s, longest / 1000);
      const reach =
        s.radius * (1 + 0.35 * s.randomness) * (s.ease === SPARK_EASINGS.spring ? 1.15 : 1) +
        s.size * (1 + 0.4 * s.randomness) +
        s.width * (s.glow > 0 ? 6 : 2) +
        6;
      const box = {
        left: Math.max(clientX - reach, 0),
        top: Math.max(clientY - reach, 0),
        right: Math.min(clientX + reach, window.innerWidth),
        bottom: Math.min(clientY + reach + fall, window.innerHeight)
      };
      if (box.right - box.left < 1 || box.bottom - box.top < 1) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil((box.right - box.left) * ratio);
      canvas.height = Math.ceil((box.bottom - box.top) * ratio);
      canvas.style.position = 'absolute';
      canvas.style.left = `${box.left}px`;
      canvas.style.top = `${box.top}px`;
      canvas.style.width = `${box.right - box.left}px`;
      canvas.style.height = `${box.bottom - box.top}px`;
      canvas.style.display = 'block';
      canvas.style.pointerEvents = 'none';
      canvas.setAttribute('aria-hidden', 'true');
      layer.appendChild(canvas);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        canvas.remove();
        return;
      }
      for (const spark of sparks) {
        const [r, g, b] = sparkChannels(ctx, spark.color);
        spark.clear = `rgba(${r}, ${g}, ${b}, 0)`;
        spark.glow = s.glow * (0.35 + 0.65 * ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255));
      }
      bursts.push({
        x: clientX,
        y: clientY,
        start: performance.now(),
        sparks,
        settings: s,
        canvas,
        ctx,
        ratio,
        left: box.left,
        top: box.top
      });
      while (bursts.length > SPARK_MAX_BURSTS) remove(bursts[0]);
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const onPointerDown = event => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      lastPress = { time: performance.now(), x: event.clientX, y: event.clientY };
      spawn(event.clientX, event.clientY);
    };

    const onClick = event => {
      if ('pointerType' in event && event.pointerType === 'mouse') return;
      if (event.detail === 0) {
        const target = event.target instanceof Element ? event.target : document.body;
        const rect = target.getBoundingClientRect();
        spawn(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return;
      }
      const recent =
        performance.now() - lastPress.time < 700 &&
        Math.hypot(event.clientX - lastPress.x, event.clientY - lastPress.y) < 12;
      if (!recent) spawn(event.clientX, event.clientY);
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('click', onClick, { passive: true });

    return {
      spark(x, y) {
        spawn(x ?? window.innerWidth / 2, y ?? window.innerHeight / 2);
      }
    };
  }

  /* ==========================================================
   * ИНИЦИАЛИЗАЦИЯ
   * ========================================================== */
  function initReactBits() {
    // Aurora в hero
    document.querySelectorAll('[data-aurora]').forEach(container => {
      const presets = {
        hero: {
          colorStops: ['#143a2b', '#2d6a4f', '#52b788', '#95d5b2'],
          amplitude: 1,
          blend: 0.55,
          speed: 0.55,
          height: 0.3,
          scale: 1.15,
          glow: 0.55,
          brightness: 0.72,
          layers: 2,
          direction: 'top',
          mouseInteraction: true,
          intro: true,
          opacity: 0.95
        }
      };
      initAurora(container, presets[container.getAttribute('data-aurora')] || {});
    });

    // ShinyText (заголовок hero)
    document.querySelectorAll('[data-shiny-text]').forEach(initShinyText);

    // GradientText (логотип)
    document.querySelectorAll('[data-gradient-text]').forEach(initGradientText);

    // SpotlightCard на карточках товаров
    document.querySelectorAll('.catalog-grid .card').forEach(card => initSpotlightCard(card));

    // ClickSpark (искры по клику)
    initClickSpark();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initReactBits);
  } else {
    initReactBits();
  }
})();
