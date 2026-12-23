(() => {
  const canvas = document.getElementById("scanlines");
  const curvature = 0.10;
  const intensity = 0.66;
  let resizeLens;

  new ResizeObserver(draw).observe(canvas);
  watchResolution();
  resizeLens = window.createLens?.(() => { resizeLens = null; });

  // Moving between displays can change pixel density without resizing the window.
  function watchResolution() {
    const resolution = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    resolution.addEventListener("change", () => {
      watchResolution();
      draw();
    }, { once: true });
  }

  function draw() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const scale = Math.min(2, window.devicePixelRatio);
    const cols = Math.round(width * scale);
    const rows = Math.round(height * scale);
    if (!cols || !rows) return;

    // A coordinate scales with its own square and the perpendicular one.
    // Use the same projection for the glass, pointer targets, and scanlines.
    const strength = 0.24 * curvature;
    const shape = width / height / 1.45;
    const horizontal = [1 - 0.29 * strength, 0.24 * strength, 0.64 * strength * Math.min(1.7, shape ** -0.75)];
    const vertical = [1 - 0.265 * strength, 0.20 * strength, 1.16 * strength * Math.min(1.2, shape ** 0.72)];

    canvas.width = cols;
    canvas.height = rows;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(cols, rows);
    const pixels = image.data;
    const beam = makeBeam(scale);
    const pitch = Math.max(5, Math.round((width < 700 ? 4.5 : 5) * scale));

    const warp = new Float32Array(cols);
    const contrast = new Float32Array(cols);
    for (let x = 0; x < cols; x++) {
      const u2 = ((2 * x + 1) / cols - 1) ** 2;
      warp[x] = vertical[0] + vertical[2] * u2;
      contrast[x] = intensity * (11 + 14 * u2);
    }

    // Sample the top half of the screen and mirror each row vertically.
    const stride = cols * 4;
    for (let y = 0; y < rows / 2; y++) {
      const v = (rows - 1 - 2 * y) / rows;
      const sweep = v * rows * (beam.length / 2) / pitch;
      const phase = vertical[1] * v * v * sweep;
      const edge = intensity * 6 * v * v;
      let i = y * stride;
      for (let x = 0; x < cols; x++) {
        const sample = Math.floor(sweep * warp[x] + phase) % beam.length;
        const gray = Math.round(248 + beam[sample] * (contrast[x] + edge));
        pixels[i++] = gray;
        pixels[i++] = gray;
        pixels[i++] = gray - 1;
        pixels[i++] = 255;
      }
      pixels.copyWithin((rows - 1 - y) * stride, y * stride, i);
    }
    ctx.putImageData(image, 0, 0);
    resizeLens?.({ width, height, scale, horizontal, vertical });
  }

  // One scanline cycle, with a tighter dark gap on high-density displays.
  function makeBeam(scale) {
    const beam = new Float32Array(512);
    const density = Math.max(1, scale);
    for (let i = 0; i < beam.length; i++) {
      const wave = (1 + Math.cos(2 * Math.PI * i / beam.length)) / 2;
      beam[i] = 0.54 - 0.14 * density - wave ** (2.8 * density - 1.2);
    }
    return beam;
  }
})();
