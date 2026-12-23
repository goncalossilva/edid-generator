// Keep the generator as ordinary HTML unless the browser can both paint it
// and move its native hit targets. Touch has no preceding hover to align them.
function createLens(onDisable) {
  const desktop = matchMedia("(hover: hover) and (pointer: fine) and (forced-colors: none)");
  // An opaque origin (including file://) cannot paint the external test-card SVG.
  if (!desktop.matches || navigator.maxTouchPoints || window.origin === "null") return;
  const canvas = document.createElement("canvas");
  if (!canvas.updateElementGeometry || !canvas.requestPaint || !("onpaint" in canvas) ||
      !document.body.moveBefore || !window.WebGL2RenderingContext?.prototype.texElementSubImage2D) return;

  const page = document.querySelector(".page");
  const overlay = document.getElementById("drop-overlay");
  const plane = document.createElement("div");
  const viewport = document.createElement("div");
  const events = new AbortController();
  const { signal } = events;
  let gl, program, projection, overscan, textureSize;
  let painted = false;

  try {
    canvas.id = "lens";
    canvas.setAttribute("content", "drawable");
    gl = canvas.getContext("webgl2", { antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
    if (!gl) return;
    program = makeProgram();
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

    plane.setAttribute("drawable", "");
    viewport.className = "viewport";
    plane.append(viewport);
    canvas.append(plane);
    page.before(canvas);

    // Verify that the hit region really moves, before putting any controls in it.
    position(0, 0);
    if (document.elementFromPoint(4, 8) !== viewport) return restore();
    position(16, 0);
    if (document.elementFromPoint(8, 8) !== canvas || document.elementFromPoint(24, 8) !== viewport) return restore();

    const scroll = window.scrollY;
    viewport.moveBefore(page, null);
    plane.moveBefore(overlay, null);
    viewport.scrollTop = scroll;
    canvas.onpaint = guard(paint);
    canvas.addEventListener("webglcontextlost", restore, { signal });
    desktop.addEventListener("change", restore, { signal });
    window.addEventListener("beforeprint", restore, { signal });
    for (const type of ["pointerover", "pointermove", "pointerdown"]) {
      canvas.addEventListener(type, guard(alignPointer), { capture: true, signal });
    }
    viewport.addEventListener("scroll", guard(() => canvas.requestPaint()), { signal });
    document.addEventListener("keydown", scrollPage, { signal });
    return guard(resize);
  } catch {
    restore();
  }

  function guard(callback) {
    return (event) => {
      try {
        callback(event);
      } catch {
        restore();
      }
    };
  }

  function restore() {
    if (signal.aborted) return;
    events.abort();
    onDisable();
    canvas.onpaint = null;
    const scroll = viewport.scrollTop;
    if (viewport.contains(page)) {
      document.body.moveBefore(page, canvas);
      document.body.moveBefore(overlay, canvas);
      window.scrollTo(0, scroll);
    }
    canvas.remove();
  }

  function resize(screen) {
    projection = screen;
    const { width, height, scale, horizontal, vertical } = screen;
    overscan = Math.ceil(height * vertical[2] / 2) + 2;
    const rows = height + 2 * overscan;
    // Supersample type on low-density displays without quadrupling a 4K texture.
    const density = Math.min(2, Math.max(scale, Math.sqrt(7700000 / (width * rows))));
    textureSize = { width: Math.round(width * density), height: Math.round(rows * density) };
    canvas.style.setProperty("--overscan", `${overscan}px`);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, textureSize.width, textureSize.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.uniform3fv(gl.getUniformLocation(program, "horizontal"), horizontal);
    gl.uniform3fv(gl.getUniformLocation(program, "vertical"), vertical);
    gl.uniform1f(gl.getUniformLocation(program, "crop"), height / rows);
    gl.uniform1f(gl.getUniformLocation(program, "offset"), Math.min(0.38, 0.38 * (density / scale - 1)));
    painted = false;
    position(0, -overscan);
    canvas.requestPaint();
    // Resizing clears the canvas. Never leave a blank but interactive form
    // if the browser fails to deliver a paint for the latest size.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (projection === screen && !painted) restore();
    }));
  }

  function paint() {
    if (!textureSize) return;
    gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, plane, textureSize);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Check texture allocation and upload once per size, not on every scroll.
    if (!painted && gl.getError() !== gl.NO_ERROR) return restore();
    painted = true;
  }

  function position(x, y) {
    canvas.updateElementGeometry(plane, { canvasTransform: new DOMMatrix().translate(x, y) });
  }

  // One matrix can't describe a curved surface. Translate the native input
  // plane to the point sampled by the shader under the mouse, without repainting.
  function alignPointer(event) {
    if (!projection) return;
    if (event.pointerType !== "mouse") return restore();
    const { width, height, horizontal, vertical } = projection;
    const u = 2 * event.clientX / width - 1;
    const v = 2 * event.clientY / height - 1;
    const dx = 1 - (horizontal[0] + horizontal[1] * u * u + horizontal[2] * v * v);
    const dy = 1 - (vertical[0] + vertical[1] * v * v + vertical[2] * u * u);
    const x = width / 2 * u * dx;
    const y = height / 2 * v * dy - overscan;
    position(x, y);
    // Invalidate a cached hit at the old coordinates before the next event.
    document.elementFromPoint(0, 0);
    if (event.type !== "pointerdown") return;

    // A press without a preceding move can already be headed to the wrong
    // control. Capture its release outside the form and revert to native HTML.
    const bounds = plane.getBoundingClientRect();
    const [hit] = document.elementsFromPoint(event.clientX, event.clientY);
    if (hit !== event.target || Math.abs(bounds.x - x) > 0.5 || Math.abs(bounds.y - y) > 0.5) {
      event.preventDefault();
      document.body.setPointerCapture(event.pointerId);
      restore();
    }
  }

  // Before focus enters the form there is no document scrollbar to receive keys.
  function scrollPage(event) {
    if (event.target !== document.body || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const pageStep = Math.round(window.innerHeight * 0.88);
    const steps = {
      PageDown: pageStep, PageUp: -pageStep, " ": event.shiftKey ? -pageStep : pageStep,
      Home: -viewport.scrollHeight, End: viewport.scrollHeight, ArrowDown: 40, ArrowUp: -40,
    };
    if (!Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    viewport.scrollBy(0, steps[event.key]);
  }

  function makeProgram() {
    const program = gl.createProgram();
    function attach(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, `#version 300 es\n${source}`);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER, `
      out vec2 uv;
      void main() {
        vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        uv = vec2(p.x, 1. - p.y);
        gl_Position = vec4(2. * p - 1., 0., 1.);
      }`);
    attach(gl.FRAGMENT_SHADER, `
      precision highp float;
      in vec2 uv;
      out vec4 color;
      uniform sampler2D pane;
      uniform vec3 horizontal, vertical;
      uniform float crop, offset;
      void main() {
        vec2 p = uv * 2. - 1.;
        vec3 terms = vec3(1., p * p);
        vec2 q = p * vec2(dot(horizontal, terms), dot(vertical, terms.xzy));
        vec2 src = q * vec2(.5, .5 * crop) + .5;
        if (abs(q.x) > 1.) color = vec4(0.);
        else if (offset > 0.) {
          vec2 d = offset / vec2(textureSize(pane, 0));
          color = .25 * (texture(pane, src - d) + texture(pane, src + d) +
                         texture(pane, src + vec2(-d.x, d.y)) + texture(pane, src + vec2(d.x, -d.y)));
        } else color = texture(pane, src);
      }`);
    gl.linkProgram(program);
    return program;
  }
}
