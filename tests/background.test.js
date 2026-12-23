const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../assets/js/background.js"), "utf8");

function render(width, height, scale = 1) {
  let draw, pixels;
  const canvas = {
    clientWidth: width,
    clientHeight: height,
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (image) => { pixels = image.data; },
    }),
  };
  vm.runInNewContext(source, {
    window: { devicePixelRatio: scale },
    document: { getElementById: (id) => id === "scanlines" ? canvas : null },
    matchMedia: () => ({ addEventListener() {} }),
    ResizeObserver: class {
      constructor(callback) { draw = callback; }
      observe() {}
    },
  });
  draw();
  return (x, y) => pixels[4 * (y * canvas.width + x)];
}

test("scanlines follow the 10% optical curve", () => {
  const gray = render(1200, 900);
  // Follow one dark line from the center to the left margin, not just its
  // phase at the ends: a stronger curve can cross several whole line pitches.
  let row = 45;
  for (let x = 600; x >= 60; x -= 10) {
    const candidates = [row - 1, row, row + 1];
    row = candidates.reduce((a, b) => gray(x, b) < gray(x, a) ? b : a);
    assert.ok(gray(x, row) < 247, `missing scanline at ${x}, ${row}`);
  }
  assert.ok(Math.abs(row - 53) <= 1, `expected about 8px of bow, got ${row - 45}px`);
});

test("falloff darkens the rim and corners without dimming the interior", () => {
  for (const [width, height, scale] of [[1200, 900, 1], [390, 844, 2]]) {
    const gray = render(width, height, scale);
    const w = width * scale;
    const h = height * scale;
    // Average across several scanlines so the check doesn't depend on their phase.
    function brightness(x, y) {
      let sum = 0;
      for (let i = 0; i < 20; i++) sum += gray(x, y + i);
      return sum / 20;
    }
    const corner = brightness(0, 0);
    assert.ok(corner > 170 && corner < 190);
    for (const edge of [brightness(0, h / 2), brightness(w / 2, 0)]) {
      assert.ok(edge > 215 && edge < 235);
    }
    assert.ok(Math.abs(brightness(w / 10, Math.round(h / 10)) - 248) < 1);
    assert.ok(Math.abs(brightness(w / 2, h / 2) - 248) < 1);
  }
});
