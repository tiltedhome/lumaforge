import {
  initialCamera,
  cameraTransform,
  toScreen,
  wallAtScreen,
} from "./render-camera.js";
import { softwareBackend } from "./render-software.js";
import { webglBackend } from "./render-webgl.js";

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
/**
 * Paints the canonical model and a world-registered forward irradiance map.
 * @param {HTMLCanvasElement} canvas
 * @param {{onToggle?:()=>void,onCameraChange?:(name:string)=>void}} callbacks
 */
export function createRenderer(canvas, { onToggle, onCameraChange } = {}) {
  let state = {
    geometry: null,
    illumination: null,
    view: "projection",
    project: {},
    settings: {},
  };
  let pose = initialCamera(),
    camera,
    frame = 0,
    disposed = false,
    software = false,
    overlay = null,
    output = canvas;
  let backend,
    gl,
    down = null,
    lastDistance = 0,
    panMid = null,
    lastCameraNotification = "";
  let settleTimer = 0,
    quality = 1,
    lastMeasured = 0,
    moving = false,
    previousFrame = 0,
    lateFrames = 0,
    earlyFrames = 0;
  function settle() {
    moving = false;
    previousFrame = 0;
    quality = 1;
    lateFrames = 0;
    earlyFrames = 0;
    request();
  }
  const pointers = new Map(),
    events = new AbortController(),
    signal = events.signal;
  const listen = (element, type, handler, options = {}) =>
    element.addEventListener(type, handler, { ...options, signal });

  function startSoftware() {
    software = true;
    // Canvas context types are immutable. Context loss may require a sibling
    // surface while pointer capture and accessibility remain on the original.
    let ctx = !gl ? canvas.getContext("2d", { alpha: false }) : null;
    if (!ctx) {
      overlay = document.createElement("canvas");
      overlay.className = canvas.className;
      overlay.setAttribute("aria-hidden", "true");
      overlay.style.cssText =
        "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
      canvas.insertAdjacentElement("afterend", overlay);
      output = overlay;
      ctx = overlay.getContext("2d", { alpha: false });
    }
    if (!ctx)
      throw Error("The browser could not create a canvas rendering context.");
    canvas.dataset.renderer = "software";
    backend = softwareBackend(ctx);
  }
  function startGPU() {
    gl = canvas.getContext("webgl2", {
      antialias: true,
      alpha: false,
      depth: true,
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    });
    if (!gl) return false;
    try {
      backend = webglBackend(gl);
      software = false;
      canvas.dataset.renderer = "webgl2";
      return true;
    } catch (error) {
      console.warn(
        "WebGL initialization failed. Using the software viewport.",
        error,
      );
      return false;
    }
  }
  if (
    new URLSearchParams(location.search).get("renderer") === "software" ||
    !startGPU()
  )
    startSoftware();
  listen(canvas, "webglcontextlost", (event) => {
    event.preventDefault();
    if (software) return;
    startSoftware();
    request();
  });
  listen(canvas, "webglcontextrestored", () => {
    const fallback = backend;
    if (!startGPU()) return;
    fallback.dispose();
    overlay?.remove();
    overlay = null;
    output = canvas;
    request();
  });
  function sceneRadius() {
    const radius =
      (state.project.shape === "square"
        ? state.project.width
        : state.project.diameter) || 96;
    if (
      state.view === "model" &&
      pose.label === "Side" &&
      !state.settings.exploded
    ) {
      const rect = canvas.getBoundingClientRect();
      return Math.max(
        (state.project.depth || 44) * 0.78,
        (radius * 0.64 * Math.min(rect.width, rect.height)) /
          Math.max(1, rect.width),
      );
    }
    if (state.view === "model")
      return radius * (state.settings.exploded ? 0.95 : 0.8);
    const wallRadius =
      (state.illumination?.extent ||
        state.geometry?.mask?.wallRadius * 1.15 ||
        160) * 1.045;
    // The oblique assembly view puts the perforated barrel at inspection scale.
    // The Front preset always fits the whole projected field.
    return pose.assemblyFraming
      ? Math.min(wallRadius, radius * 1.4)
      : wallRadius;
  }
  function paint() {
    frame = 0;
    if (disposed) return;
    const rect = canvas.getBoundingClientRect();
    const hidden = rect.width < 1 || rect.height < 1;
    if (overlay) overlay.hidden = hidden;
    if (hidden) return;
    const active = moving,
      now = performance.now();
    if (active) {
      const elapsed = previousFrame ? now - previousFrame : 0;
      if (elapsed > 38) lateFrames++;
      else lateFrames = 0;
      if (elapsed > 0 && elapsed < 20) earlyFrames++;
      else earlyFrames = 0;
      if (lateFrames >= 2) {
        quality = Math.max(0.3, quality * 0.68);
        lateFrames = 0;
        earlyFrames = 0;
      }
      if (earlyFrames >= 14) {
        quality = Math.min(1, quality / 0.85);
        earlyFrames = 0;
      }
      previousFrame = now;
    }
    const maxPixels = software ? (active ? 150000 : 480000) : 2400000;
    const ratio =
      Math.min(
        window.devicePixelRatio || 1,
        active ? 1.7 : 2,
        Math.sqrt(maxPixels / (rect.width * rect.height)),
      ) * quality;
    const width = Math.max(1, Math.round(rect.width * ratio)),
      height = Math.max(1, Math.round(rect.height * ratio));
    if (output.width !== width || output.height !== height) {
      output.width = width;
      output.height = height;
    }
    pose.centerZ =
      state.view === "model" || pose.assemblyFraming
        ? (state.project.depth || 44) * 0.5
        : 0;
    camera = cameraTransform(pose, width, height, sceneRadius());
    const start = performance.now();
    state.interacting = active;
    backend.paint(state, camera);
    lastMeasured = performance.now() - start;
    // Degrade raster density only during input. Idle frames render at full resolution.
    if (active) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, 350);
    }
  }
  function request() {
    if (!frame && !disposed) frame = requestAnimationFrame(paint);
  }
  function interaction() {
    if (!moving) quality = 0.83;
    moving = true;
    clearTimeout(settleTimer);
    const descriptor = pose.label;
    if (descriptor !== lastCameraNotification) {
      onCameraChange?.(descriptor);
      lastCameraNotification = descriptor;
    }
    request();
  }
  function pan(dx, dy) {
    const r = canvas.getBoundingClientRect(),
      c = cameraTransform(pose, r.width, r.height, sceneRadius());
    if (state.view === "model") {
      // Translate in screen axes for edge-on and rear inspection.
      pose.pan = [0, 1, 2].map(
        (i) => (pose.pan[i] || 0) + (-dx * c.right[i] + dy * c.up[i]) / c.scale,
      );
      return;
    }
    const a = wallAtScreen(c, r.width / 2, r.height / 2);
    const b = wallAtScreen(c, r.width / 2 + dx, r.height / 2 + dy);
    pose.pan = [pose.pan[0] + a[0] - b[0], pose.pan[1] + a[1] - b[1]];
  }
  function orbit(dx, dy) {
    pose.yaw =
      state.view === "model"
        ? pose.yaw - dx * 0.007
        : clamp(pose.yaw - dx * 0.007, -1.19, 1.19);
    const limit = state.view === "model" ? 1.46 : 1.12;
    pose.pitch = clamp(pose.pitch + dy * 0.007, -limit, limit);
    pose.perspective = true;
    pose.label = "Perspective";
  }
  function zoom(factor) {
    pose.zoom = clamp(pose.zoom * factor, 0.42, 5);
    interaction();
  }
  function twoFinger() {
    const [a, b] = [...pointers.values()];
    return {
      d: Math.hypot(a.x - b.x, a.y - b.y),
      mid: [(a.x + b.x) / 2, (a.y + b.y) / 2],
    };
  }
  canvas.style.touchAction = "none";
  if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;
  if (!canvas.hasAttribute("aria-label"))
    canvas.setAttribute(
      "aria-label",
      "Lamp viewport. Arrow keys orbit, plus and minus zoom, Home resets.",
    );
  listen(canvas, "pointerdown", (e) => {
    if (e.button > 2) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1)
      down = {
        x: e.clientX,
        y: e.clientY,
        click: e.button === 0,
        pan: e.shiftKey || e.button !== 0,
      };
    else {
      down.click = false;
      const { d, mid } = twoFinger();
      lastDistance = d;
      panMid = mid;
    }
  });
  listen(canvas, "pointermove", (e) => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    const dx = e.clientX - old.x,
      dy = e.clientY - old.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2) {
      const { d, mid } = twoFinger();
      if (lastDistance > 2)
        pose.zoom = clamp((pose.zoom * d) / lastDistance, 0.42, 5);
      if (panMid) pan(mid[0] - panMid[0], mid[1] - panMid[1]);
      panMid = mid;
      lastDistance = d;
    } else {
      if (down?.click && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4)
        return;
      if (down) down.click = false;
      if (down?.pan || e.shiftKey) pan(dx, dy);
      else orbit(dx, dy);
    }
    interaction();
  });
  function release(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (
      !pointers.size &&
      down?.click &&
      e.type === "pointerup" &&
      state.view === "projection" &&
      camera
    ) {
      const rect = canvas.getBoundingClientRect(),
        c = cameraTransform(pose, rect.width, rect.height, sceneRadius());
      const top = (state.project.depth || 44) + 0.9,
        diameter = state.project.buttonDiameter || 14;
      const [cx, cy] = toScreen(c, [0, 0, top]);
      const targetRadius = Math.max(17, diameter * 0.58 * c.scale);
      if (
        Math.hypot(e.clientX - rect.left - cx, e.clientY - rect.top - cy) <=
        targetRadius
      )
        onToggle?.();
    }
    if (!pointers.size) down = null;
    lastDistance = 0;
    panMid = null;
  }
  listen(canvas, "pointerup", release);
  listen(canvas, "pointercancel", release);
  listen(canvas, "lostpointercapture", release);
  listen(canvas, "contextmenu", (e) => e.preventDefault());
  listen(
    canvas,
    "wheel",
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-clamp(e.deltaY, -200, 200) * 0.0018));
    },
    { passive: false },
  );
  listen(canvas, "keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case "ArrowLeft":
        orbit(-12, 0);
        break;
      case "ArrowRight":
        orbit(12, 0);
        break;
      case "ArrowUp":
        orbit(0, -12);
        break;
      case "ArrowDown":
        orbit(0, 12);
        break;
      case "+":
      case "=":
        zoom(1.15);
        break;
      case "-":
        zoom(1 / 1.15);
        break;
      case "Home":
        pose = initialCamera();
        break;
      case "Enter":
      case " ":
        if (state.view === "projection") onToggle?.();
        break;
      default:
        return;
    }
    e.preventDefault();
    interaction();
  });
  const observer = new ResizeObserver(request);
  observer.observe(canvas);
  request();
  return {
    update(patch) {
      if (
        patch.view?.toLowerCase() === "projection" &&
        state.view === "model" &&
        (Math.abs(pose.yaw) > 1.19 || Math.abs(pose.pitch) > 1.12)
      ) {
        pose = initialCamera();
        onCameraChange?.(pose.label);
        lastCameraNotification = pose.label;
      }
      state = {
        ...state,
        ...patch,
        view: (patch.view || state.view).toLowerCase(),
        project: { ...state.project, ...patch.project },
      };
      request();
    },
    options(patch) {
      state.settings = { ...state.settings, ...patch };
      request();
    },
    reset() {
      pose = initialCamera();
      interaction();
    },
    setCamera(name) {
      pose = initialCamera(String(name).toLowerCase());
      interaction();
    },
    zoom,
    snapshot() {
      moving = false;
      quality = 1;
      previousFrame = 0;
      paint();
      return output.toDataURL("image/png");
    },
    get metrics() {
      return { backend: canvas.dataset.renderer, cpuSubmitMs: lastMeasured };
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      clearTimeout(settleTimer);
      observer.disconnect();
      events.abort();
      backend.dispose();
      overlay?.remove();
    },
  };
}
