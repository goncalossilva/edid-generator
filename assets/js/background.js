(() => {
  const canvas = document.getElementById("scanlines");
  const curvature = 0.10;
  const intensity = 0.66;

  new ResizeObserver(draw).observe(canvas);
  watchResolution();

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

    const strength = 0.24 * curvature;
    const shape = width / height / 1.45;
    const bendX = 0.64 * strength * Math.min(1.7, shape ** -0.75);
    const bendY = 1.16 * strength * Math.min(1.2, shape ** 0.72);
    const rim = 0.122 * Math.min(width, height, 1100);

    canvas.width = cols;
    canvas.height = rows;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(cols, rows);
    const pixels = image.data;
    const beam = makeBeam(scale);
    const pitch = Math.max(5, Math.round((width < 700 ? 4.5 : 5) * scale));

    const warp = new Float32Array(cols);
    const contrast = new Float32Array(cols);
    const side = new Float32Array(cols);
    const bow = new Float32Array(cols);
    for (let x = 0; x < cols; x++) {
      const u = (2 * x + 1) / cols - 1;
      const u2 = u * u;
      warp[x] = 1 - 0.265 * strength + bendY * u2;
      contrast[x] = intensity * (11 + 14 * u2);
      side[x] = 1 - (1 - Math.abs(u)) * width / (2 * rim);
      bow[x] = bendY * (1 - u2) * height / (2 * rim);
    }

    // Sample the top half of the screen and mirror each row vertically.
    const stride = cols * 4;
    for (let y = 0; y < rows / 2; y++) {
      const v = (rows - 1 - 2 * y) / rows;
      const sweep = v * rows * (beam.length / 2) / pitch;
      const phase = 0.20 * strength * v * v * sweep;
      const edge = intensity * 6 * v * v;
      const top = 1 - (1 - v) * height / (2 * rim);
      const inset = bendX * (1 - v * v) * width / (2 * rim);
      let i = y * stride;
      for (let x = 0; x < cols; x++) {
        const sample = Math.floor(sweep * warp[x] + phase) % beam.length;
        const gray = Math.round(248 + beam[sample] * (contrast[x] + edge));
        // Light falls off along the curved rim, most strongly at the corners.
        const dx = Math.max(0, side[x] - inset);
        const dy = Math.max(0, top - bow[x]);
        const shade = 0.155 * (dx * dx * dx + dy * dy * dy) + 0.043 * (dx * dy) ** 2;
        pixels[i++] = gray + (29 - gray) * shade;
        pixels[i++] = gray + (33 - gray) * shade;
        pixels[i++] = gray - 1 + (39 - gray) * shade;
        pixels[i++] = 255;
      }
      pixels.copyWithin((rows - 1 - y) * stride, y * stride, i);
    }
    ctx.putImageData(image, 0, 0);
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
