(() => {
  const noise = document.getElementById("static");
  const scanlines = document.getElementById("scanlines");
  const curvature = 0.087;
  const tileSize = 256;
  const tile = makeNoiseTile();

  // Both layers use the same radial lens. Only the noise moves, via CSS.
  new ResizeObserver(() => {
    const width = scanlines.clientWidth;
    const height = scanlines.clientHeight;
    if (!width || !height) return;
    drawStatic(width, height);
    drawScanlines(width, height);
  }).observe(scanlines);

  function drawStatic(width, height) {
    // Include the extra pixels that slide into view during the animation.
    const cols = noise.clientWidth;
    const rows = noise.clientHeight;
    noise.width = cols;
    noise.height = rows;
    const ctx = noise.getContext("2d", { alpha: false });
    const image = ctx.createImageData(cols, rows);
    const pixels = image.data;
    const mask = tileSize - 1;
    let i = 0;
    for (let y = 0; y < rows; y++) {
      const dy = y + 0.5 - rows / 2;
      const v2 = (2 * dy / height) ** 2;
      for (let x = 0; x < cols; x++) {
        const dx = x + 0.5 - cols / 2;
        const lens = curvature * ((2 * dx / width) ** 2 + v2);
        const sx = Math.round(x + dx * lens) & mask;
        const sy = Math.round(y + dy * lens) & mask;
        const gray = tile[sy * tileSize + sx];
        pixels[i++] = gray;
        pixels[i++] = gray;
        pixels[i++] = gray;
        pixels[i++] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  function drawScanlines(width, height) {
    const scale = Math.min(2, window.devicePixelRatio);
    scanlines.width = Math.round(width * scale);
    scanlines.height = Math.round(height * scale);
    const ctx = scanlines.getContext("2d");
    ctx.scale(scale, scale);
    const ink = ctx.createLinearGradient(0, 0, width, 0);
    ink.addColorStop(0, "rgba(20, 23, 29, 0.091)");
    ink.addColorStop(0.18, "rgba(20, 23, 29, 0.054)");
    ink.addColorStop(0.5, "rgba(20, 23, 29, 0.025)");
    ink.addColorStop(0.82, "rgba(20, 23, 29, 0.054)");
    ink.addColorStop(1, "rgba(20, 23, 29, 0.091)");
    ctx.strokeStyle = ink;

    // Invert the lens along each horizontal line, extending beyond the corners.
    const extent = height * 0.675;
    for (let line = -extent; line <= extent; line += 4) {
      ctx.beginPath();
      for (let x = 0; x < width + 8; x += 8) {
        const u = 2 * x / width - 1;
        let y = line;
        for (let i = 0; i < 3; i++) {
          y = line / (1 + curvature * (u * u + (2 * y / height) ** 2));
        }
        ctx.lineTo(x, y + height / 2);
      }
      ctx.stroke();
    }
  }

  // Short horizontal runs mixed with fine grain give the static its TV texture.
  function makeNoiseTile() {
    const tile = new Uint8ClampedArray(tileSize * tileSize);
    for (let y = 0; y < tileSize; y++) {
      const gain = 0.87 + Math.random() * 0.18 + (y % 2) * 0.08;
      let x = 0;
      while (x < tileSize) {
        const signal = Math.random() ** 2.95;
        const end = Math.min(tileSize, x + 1 + Math.floor(3.2 * Math.random() ** 2.4));
        for (; x < end; x++) {
          const density = gain * (0.82 * signal + 0.18 * Math.random() ** 2.1);
          tile[y * tileSize + x] = 255 * (1 - density);
        }
      }
    }
    return tile;
  }
})();
