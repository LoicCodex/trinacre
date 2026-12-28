// The three pearls on their thread, drawn by the graphics card (WebGL2), without any library.

export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const REST = 20; // seconds without mouse or change before everything stands still
const THREAD = 72; // pieces of the thread
const TINTS = {
  // body: the base colour. orient: where the rainbow of the nacre begins. strength: how intense it is.
  solana: { body: [.30, .44, .42], orient: .52, strength: .62, seed: [.60, .38, .86] },
  ton: { body: [.62, .73, .88], orient: .12, strength: .30, seed: [.13, .50, .86] },
  ethereum: { body: [.95, .87, .82], orient: .80, strength: .26, seed: [.72, .28, .33] },
};

const VERTICES = `#version 300 es
in vec2 corner;
uniform vec2 screen, center;
uniform float radius;
out vec2 p;
void main() {
  p = corner * 1.24;
  vec2 here = (center + p * vec2(1., -1.) * radius) / screen * 2. - 1.;
  gl_Position = vec4(here * vec2(1., -1.), 0., 1.);
}`;

const PIXELS = `#version 300 es
precision highp float;
in vec2 p;
uniform vec3 body, seed, light; // seed: the small dot in the middle
uniform float orient, strength, radius, spin, cut, size, chosen;
uniform vec2 layer;  // the two radii of the layer being pointed at
uniform vec2 ring;   // progress of the cycle, then opacity
uniform sampler2D layers;
out vec4 color;

const vec3 CUT = vec3(.1932, .2415, .9510); // the pearl is sliced slightly off its axis

vec3 spectrum(float t) { return .5 + .5 * cos(6.2832 * (t + vec3(0., .33, .67))); }
float random(vec3 q) { q = fract(q * .3183 + .1); q *= 17.; return fract(q.x * q.y * q.z * (q.x + q.y + q.z)); }
float noise(vec3 q) {
  vec3 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f);
  vec2 e = vec2(0., 1.);
  return mix(mix(mix(random(i), random(i + e.yxx), f.x), mix(random(i + e.xyx), random(i + e.yyx), f.x), f.y),
             mix(mix(random(i + e.xxy), random(i + e.yxy), f.x), mix(random(i + e.xyy), random(i + e.yyy), f.x), f.y), f.z);
}
vec3 turn(vec3 q) { float c = cos(spin), s = sin(spin); return vec3(c * q.x + s * q.z, q.y, c * q.z - s * q.x); }

vec3 nacre(vec3 n) {
  float day = dot(n, light) * .5 + .5, rim = 1. - n.z;
  vec3 m = turn(n);
  float veil = noise(m * 1.7 + 3.) * .6 + noise(m * vec3(3.2, 6., 3.2)) * .25;
  vec3 c = body * mix(.13, 1.04, pow(day, 1.7));
  // The orient: light bounces between layers so thin that it splits into colours
  vec3 film = spectrum(orient + n.z * .85 + veil * .55 + dot(n, light) * .22);
  c += (film - .42) * strength * (.3 + .7 * rim) * (.25 + .75 * day);
  // What the surface reflects: a window, a pale ceiling, the floor
  vec3 r = 2. * n.z * n - vec3(0., 0., 1.);
  vec2 f = vec2(dot(r, normalize(cross(vec3(0., 1., 0.), light))), r.y - light.y);
  float window = smoothstep(.30, .16, abs(f.x)) * smoothstep(.34, .2, abs(f.y)) * smoothstep(.55, .8, dot(r, light));
  c += window * (.34 + .2 * veil);
  c += pow(max(dot(r, light), 0.), 7.) * .20;
  c += body * smoothstep(-.1, -.95, r.y) * rim * .55;
  return c;
}

vec3 slice(vec3 q) {
  float r = length(q);
  vec4 t = texture(layers, vec2(r, .5));
  float grain = noise(vec3(q.xy * 7. + 5., r * 16.));
  // The layers shine like nacre, the core (your stake) stays dark
  vec3 c = mix(body, vec3(1., .985, .96), .42) * mix(.74, 1.02, t.r);
  c += (spectrum(orient + r * .9 + t.r * .30 + grain * .25) - .5) * .22;
  c = mix(c, c * .5, t.g * .6);
  vec3 core = body * (.36 + .07 * sin(r * 95. + grain * 5.) * smoothstep(.05, .2, r)) + (spectrum(orient + r) - .5) * .05;
  core = mix(seed, core, smoothstep(.050, .058, r));
  c = mix(c, core, t.b);
  float shown = step(.0001, layer.y) * smoothstep(layer.x - .004, layer.x, r) * smoothstep(layer.y + .004, layer.y, r);
  c = mix(c * mix(1., .62, step(.0001, layer.y)), vec3(1., .97, .86), shown * .9);
  return c * (.9 + .16 * dot(normalize(q + CUT * .8), light));
}

void main() {
  float pixel = 1. / radius, d = length(p);
  vec3 c = vec3(0.);
  float a = 0.;
  float edge = smoothstep(size + pixel * .7, size - pixel * .7, d);
  if (edge > 0.) {
    float z = sqrt(max(size * size - d * d, 0.));
    vec3 n = vec3(p, z) / size;
    c = nacre(normalize(n));
    // The cutting plane moves towards the centre: where it passes in front of the surface, the inside shows
    float zPlane = (cut * size - dot(p, CUT.xy)) / CUT.z;
    float inside = smoothstep(-pixel, pixel, z - zPlane);
    if (inside > 0. && cut < .999) {
      vec3 q = vec3(p, zPlane);
      c = mix(c, slice(q), inside);
      c += smoothstep(3.5 * pixel, 0., abs(z - zPlane)) * .12;
    }
    c *= mix(.72, 1., chosen);
    a = edge;
  }
  if (ring.y > 0.) {
    float thick = smoothstep(1.4 * pixel, .5 * pixel, abs(d - 1.13));
    float angle = fract(atan(p.x, p.y) / 6.28318 + 1.);
    float line = thick * mix(.2, .95, step(angle, ring.x)) * ring.y;
    vec2 head = 1.13 * vec2(sin(ring.x * 6.28318), cos(ring.x * 6.28318));
    line = max(line, smoothstep(5. * pixel, 3.6 * pixel, distance(p, head)) * ring.y);
    c = mix(c, vec3(.96, .93, .89), line * (1. - a));
    a = max(a, line);
  }
  c += (random(vec3(gl_FragCoord.xy * .37, 1.)) - .5) / 160.; // keeps the shading free of visible steps
  color = vec4(clamp(c, 0., 1.) * a, a);
}`;

const THREAD_VERTICES = `#version 300 es
in vec3 point; uniform vec2 screen; out float side;
void main() { side = point.z; gl_Position = vec4((point.xy / screen * 2. - 1.) * vec2(1., -1.), 0., 1.); }`;
const THREAD_PIXELS = `#version 300 es
precision mediump float; in float side; out vec4 color;
void main() { float a = smoothstep(1., .35, abs(side)) * .55; color = vec4(vec3(.96, .93, .89) * a, a); }`;

function compile(gl, vertices, pixels) {
  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, vertices], [gl.FRAGMENT_SHADER, pixels]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, vertices === VERTICES ? "corner" : "point");
  gl.linkProgram(program);
  const uniforms = new Proxy({}, { get: (found, name) => (found[name] ??= gl.getUniformLocation(program, name)) });
  return { program, uniforms };
}

/** A spring: the value rushes to its target, goes a little past it, then settles. */
class Spring {
  constructor(value, stiffness = 90, damping = 15) { Object.assign(this, { value, target: value, speed: 0, stiffness, damping }); }
  step(dt) {
    if (reducedMotion) { this.value = this.target; return false; }
    for (let i = 0; i < 2; i++) {
      this.speed += ((this.target - this.value) * this.stiffness - this.speed * this.damping) * (dt / 2);
      this.value += this.speed * (dt / 2);
    }
    return Math.abs(this.target - this.value) + Math.abs(this.speed) > 5e-4 * Math.max(1, Math.abs(this.target));
  }
}

/**
 * layout(w, h) says where the pearls go: { main: [x, y, radius], before: [...], after: [...], thread: [start, end] }.
 * onPick(name): a small pearl was clicked or pulled. onPearl(): a click on the big one.
 * onLayer(number or null): the mouse passes over a layer. onFrame(places): after each drawing.
 */
export function createScene(canvas, names, { layout, onPick, onPearl, onLayer, onFrame }) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
  if (!gl) return null;
  const pearl = compile(gl, VERTICES, PIXELS), thread = compile(gl, THREAD_VERTICES, THREAD_PIXELS);
  const square = gl.createBuffer(), ribbon = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, square);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
  gl.enableVertexAttribArray(0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let [w, h, density] = [0, 0, 1], places, chosen = 0, limits = [.42, 1], pointable = true, shown = null, drag = null;
  const pearls = names.map((name) => ({ name, x: new Spring(0, 60, 12), y: new Spring(0, 60, 12), r: new Spring(0, 60, 13), spin: 0, ...TINTS[name] }));
  const gaze = { x: new Spring(0, 30, 11), y: new Spring(0, 30, 11) };
  const cut = new Spring(1, 26, 10.5), size = new Spring(1, 34, 11), ring = new Spring(0, 40, 13);
  let progress = 0;

  // --- The engine: about 70 frames a second at most, and nothing at all once everything has settled ---
  let request = 0, last = 0, idle = 0;
  const schedule = () => { if (places) request ||= requestAnimationFrame(frame); }; // nothing to draw before the first resize()
  const wake = () => { idle = 0; schedule(); };
  function frame(now) {
    request = 0;
    const dt = (now - last) / 1000;
    if (dt < .014) return schedule(); // a gaming screen asks for 280 of them: no use
    last = now;
    if (step(Math.min(dt, 1 / 30))) schedule();
  }
  function step(dt) {
    idle += dt;
    const drift = reducedMotion ? 0 : Math.min(1, Math.max(0, (REST - idle) / 4)); // slows down before stopping
    let moving = drift > 0 && document.hasFocus();
    for (const s of [cut, size, ring, gaze.x, gaze.y]) moving = s.step(dt) || moving;
    for (const p of pearls) {
      for (const s of [p.x, p.y, p.r]) moving = s.step(dt) || moving;
      p.spin += dt * .16 * drift + (p.x.speed + p.y.speed) * dt * .004;
    }
    draw();
    return moving && !document.hidden;
  }

  // --- The drawing ---------------------------------------------------------------------------
  function draw() {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawThread();
    gl.useProgram(pearl.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, square);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const u = pearl.uniforms;
    gl.uniform2f(u.screen, w, h);
    const light = [-.48 + gaze.x.value * .5, .60 - gaze.y.value * .4, .64];
    const norm = Math.hypot(...light);
    gl.uniform3f(u.light, ...light.map((n) => n / norm));
    for (const p of [...pearls].sort((a, b) => a.r.value - b.r.value)) {
      const main = p === pearls[chosen], radius = p.r.value;
      if (radius < 1) continue;
      gl.uniform2f(u.center, p.x.value, p.y.value);
      gl.uniform1f(u.radius, radius);
      gl.uniform3f(u.body, ...p.body);
      gl.uniform3f(u.seed, ...p.seed);
      gl.uniform1f(u.orient, p.orient);
      gl.uniform1f(u.strength, p.strength);
      gl.uniform1f(u.spin, p.spin);
      gl.uniform1f(u.chosen, Math.min(1, radius / (places.main[2] * .7)));
      gl.uniform1f(u.cut, main ? cut.value : 1);
      gl.uniform1f(u.size, main ? size.value : 1);
      gl.uniform2f(u.ring, progress, main ? Math.max(0, ring.value) : 0);
      const [from, to] = main && shown !== null ? limits.slice(shown, shown + 2) : [0, 0];
      gl.uniform2f(u.layer, from, to);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    onFrame(pearls.map((p) => ({ name: p.name, x: p.x.value, y: p.y.value, r: p.r.value })));
  }

  /** A smooth curve through the three pearls, in the order they have on screen. */
  function drawThread() {
    const vertical = places.thread[0][1] !== places.thread[1][1];
    const centers = pearls.map((p) => [p.x.value, p.y.value]).sort((a, b) => (vertical ? a[1] - b[1] : a[0] - b[0]));
    const points = [places.thread[0], ...centers, places.thread[1]];
    const curve = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b, c, d] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
      for (let n = 0; n < THREAD / 4; n++) {
        const t = n / (THREAD / 4);
        curve.push([0, 1].map((k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
          + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
      }
    }
    curve.push(points.at(-1));
    const vertices = curve.flatMap(([x, y], i) => {
      const [next, previous] = [curve[i + 1] ?? [x, y], curve[i - 1] ?? [x, y]];
      const [dx, dy] = [next[0] - previous[0], next[1] - previous[1]], n = Math.hypot(dx, dy) || 1;
      const [ox, oy] = [(-dy / n) * 1.5, (dx / n) * 1.5];
      return [x + ox, y + oy, 1, x - ox, y - oy, -1];
    });
    gl.useProgram(thread.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbon);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.uniform2f(thread.uniforms.screen, w, h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, vertices.length / 3);
  }

  // --- Where each pearl goes ------------------------------------------------------------------
  function arrange(atOnce) {
    const spots = [places.main, places.after, places.before];
    pearls.forEach((p, i) => {
      [p.x.target, p.y.target, p.r.target] = spots[(i - chosen + 3) % 3];
      if (atOnce) for (const s of [p.x, p.y, p.r]) Object.assign(s, { value: s.target, speed: 0 });
    });
    wake();
  }
  function resize() {
    const first = !w;
    [w, h, density] = [canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio, 2)];
    if (!w) return;
    [canvas.width, canvas.height] = [Math.round(w * density), Math.round(h * density)];
    places = layout(w, h);
    arrange(true);
    if (first && !reducedMotion) { // they roll in, one after the other
      pearls.forEach((p, i) => { p.y.value -= h * (1.1 + ((i - chosen + 3) % 3) * .25); });
    }
    draw();
  }
  new ResizeObserver(resize).observe(canvas);
  addEventListener("focus", wake);
  document.addEventListener("visibilitychange", wake);

  // --- Mouse and finger -----------------------------------------------------------------------
  const position = (e) => { const box = canvas.getBoundingClientRect(); return [e.clientX - box.left, e.clientY - box.top]; };
  const pearlAt = ([x, y]) => pearls.filter((p) => Math.hypot(x - p.x.value, y - p.y.value) < Math.max(p.r.value, 24))
    .sort((a, b) => b.r.value - a.r.value)[0];

  /** The number of the layer under the mouse: we redo the graphics card's calculation. */
  function layerAt([x, y]) {
    const p = pearls[chosen], u = (x - p.x.value) / p.r.value, v = (p.y.value - y) / p.r.value;
    const [a, b, c] = [.1932, .2415, .951];
    const z = (cut.value * size.value - u * a - v * b) / c, radius = Math.hypot(u, v, z);
    if (!pointable || cut.target > .5 || radius > size.value || radius < limits[0]) return null;
    const number = limits.findIndex((limit) => limit > radius) - 1;
    return number >= 0 ? number : null;
  }
  function show(number) {
    if (number === shown) return;
    shown = number;
    onLayer(number);
    wake();
  }
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") {
      gaze.x.target = (e.clientX / innerWidth) * 2 - 1;
      gaze.y.target = (e.clientY / innerHeight) * 2 - 1;
      wake();
    }
    if (drag) {
      const [x, y] = position(e);
      if (Math.hypot(x - drag.from[0], y - drag.from[1]) > 6) drag.moved = true;
      if (!drag.moved || (drag.pearl === pearls[chosen] && cut.target < .5)) return;
      drag.pearl.x.target = drag.target[0] + (x - drag.from[0]) * .6;
      drag.pearl.y.target = drag.target[1] + (y - drag.from[1]) * .6;
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    const here = position(e), under = pearlAt(here);
    canvas.style.cursor = under ? "pointer" : "";
    if (cut.target < .5) show(layerAt(here));
  });
  canvas.addEventListener("pointerleave", () => show(null));
  canvas.addEventListener("pointerdown", (e) => {
    const here = position(e), under = pearlAt(here);
    if (cut.target < .5) show(layerAt(here));
    if (under) drag = { pearl: under, from: here, target: [under.x.target, under.y.target], moved: false };
  });
  addEventListener("pointerup", () => {
    if (!drag) return;
    const { pearl: p, moved } = drag;
    drag = null;
    arrange(); // let go, it returns to its thread
    if (p !== pearls[chosen]) onPick(p.name);
    else if (!moved) onPearl();
  });
  addEventListener("pointercancel", () => { if (drag) { drag = null; arrange(); } });

  return {
    choose(name) { chosen = names.indexOf(name); show(null); if (places) arrange(); },
    open(yes) { cut.target = yes ? 0 : 1; if (!yes) show(null); wake(); },
    show,
    /**
     * The radii of the layers, from the core to the surface. `from`: the pearl grows again
     * from that size. `canPoint`: the mouse can point at a layer. */
    setLayers(radii, { from, canPoint = true } = {}) {
      [limits, pointable] = [radii, canPoint];
      show(null);
      const width = 1024, points = new Uint8Array(width * 4);
      for (let i = 0; i < width; i++) {
        const r = (i + .5) / width, n = limits.findIndex((limit) => limit > r);
        const gap = Math.min(...limits.map((limit) => Math.abs(limit - r)));
        points.set([n > 0 ? 95 + ((n * 97) % 160) : 200, Math.max(0, 1 - gap * 420) * 255, n === 0 ? 255 : 0, 255], i * 4);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, points);
      if (from != null) Object.assign(size, { value: reducedMotion ? 1 : from, speed: 0 });
      wake();
    },
    grow(radius) { size.target = radius; wake(); },
    setProgress(part) { progress = part; if (!request) schedule(); },
    showRing(yes) { ring.target = yes ? 1 : 0; wake(); },
    /** A copy of the image, for the card to share. */
    photo() {
      draw();
      const p = pearls[chosen], side = p.r.value * 2.04, edge = (n) => (n - side / 2) * density;
      const copy = Object.assign(document.createElement("canvas"), { width: 1000, height: 1000 });
      copy.getContext("2d").drawImage(canvas, edge(p.x.value), edge(p.y.value), side * density, side * density, 0, 0, 1000, 1000);
      return copy;
    },
  };
}
