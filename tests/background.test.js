const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scripts = ["lens.js", "background.js"].map((name) =>
  fs.readFileSync(path.join(__dirname, "../assets/js", name), "utf8")
);

// A desktop browser can expose all the drawing APIs but still deny a WebGL context.
function render({ touchPoints = 0, origin = "https://edid.build" } = {}) {
  let requests = 0;
  let draw, pixels;
  const scanlines = {
    clientWidth: 1200,
    clientHeight: 900,
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (image) => { pixels = image.data; },
    }),
  };
  const window = {
    origin,
    devicePixelRatio: 1,
    navigator: { maxTouchPoints: touchPoints },
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    WebGL2RenderingContext: class { texElementSubImage2D() {} },
    AbortController,
    ResizeObserver: class {
      constructor(callback) { draw = callback; }
      observe() {}
    },
    document: {
      body: { moveBefore() {} },
      getElementById: (id) => id === "scanlines" ? scanlines : null,
      querySelector: () => null,
      createElement: () => ({
        setAttribute() {}, updateElementGeometry() {}, requestPaint() {}, onpaint: null,
        getContext() { requests++; return null; },
      }),
    },
  };
  window.window = window;
  const context = vm.createContext(window);
  for (const script of scripts) vm.runInContext(script, context);
  draw();
  return { requests, pixels };
}

test("a fine pointer does not opt a touchscreen or an opaque origin into the lens", () => {
  assert.equal(render({ touchPoints: 1 }).requests, 0);
  assert.equal(render({ origin: "null" }).requests, 0);
});

test("without WebGL, the scanlines still follow the 10% optical curve", () => {
  const { requests, pixels } = render();
  assert.equal(requests, 1);
  // Follow one dark line from the center to the left margin, not just its
  // phase at the ends: a stronger curve can cross several whole line pitches.
  const gray = (x, y) => pixels[4 * (y * 1200 + x)];
  let row = 45;
  for (let x = 600; x >= 60; x -= 10) {
    const candidates = [row - 1, row, row + 1];
    row = candidates.reduce((a, b) => gray(x, b) < gray(x, a) ? b : a);
    assert.ok(gray(x, row) < 247, `missing scanline at ${x}, ${row}`);
  }
  assert.ok(Math.abs(row - 53) <= 1, `expected about 8px of bow, got ${row - 45}px`);
});
