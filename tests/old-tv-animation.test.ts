// Run:  node --experimental-strip-types old-tv-animation.test.ts
// Pixel tests need Playwright with Chromium (set NODE_PATH for a global install).
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { createServer } from "node:http";
import {
  OLD_TV_KEYFRAMES, sampleOldTvPose, sampleOldTv, sampleOldTvPreview,
  fromStudioSettings, isAtRest,
} from "../lib/studio/old-tv-animation.ts";
import {
  STUDIO_ELEMENT_OLD_TV,
  getStudioElementPreviewDurationMs,
  getStudioOldTvSettings,
  sampleStudioOldTvFrame,
  sampleStudioOldTvPreview,
  shouldUseOldTvCanvas,
} from "../lib/studio/element-animation.ts";

let count = 0;
function check(ok: boolean, msg: string): void {
  count++;
  if (!ok) throw new Error(`FAILED: ${msg}`);
}
const near = (a: number, b: number, msg: string, eps = 1e-6) =>
  check(Math.abs(a - b) <= eps, `${msg}: got ${a}, expected ${b}`);
const throws = (fn: () => unknown, msg: string) => {
  let threw = false;
  try { fn(); } catch { threw = true; }
  check(threw, msg);
};

// Every measured keyframe
for (const k of OLD_TV_KEYFRAMES) {
  const p = sampleOldTvPose(k[0]! / 30);
  const got = [p.scaleX, p.scaleY, p.x, p.y, p.curveX, p.curveY, p.redX, p.redY,
    p.blueX, p.blueY, ...p.matrix, ...p.gamma];
  got.forEach((v, i) => near(v, k[i + 1]!, `frame ${k[0]} value ${i}`));
}
// Interpolation, start, end
near(sampleOldTvPose(13 / 30).scaleX, (0.419 + 0.7403) / 2, "frame 13 interpolated", 1e-4);
near(sampleOldTvPose(0).scaleX, 0.012, "starts as a dot");
check(isAtRest(sampleOldTvPose(29 / 30)) && isAtRest(sampleOldTvPose(1)), "ends at rest");
check(!isAtRest(sampleOldTvPose(0.8)), "flash is not at rest");
for (let i = 0; i <= 600; i++) {
  const p = sampleOldTvPose(i / 600);
  check([p.scaleX, p.scaleY, ...p.gamma].every((v) => Number.isFinite(v) && v > 0), "values stay valid");
}

const t = { start: 2, duration: 6 };
// Delay, speed, entrance only
check(sampleOldTv(1.9, t).visible === false, "not on timeline yet");
const waiting = sampleOldTv(2.2, t, { delay: 0.5 });
check(waiting.visible && waiting.phase === "delay" && waiting.pose === null, "original during delay");
check(!sampleOldTv(2.2, t, { delay: 0.5, duringDelay: "hidden" }).visible, "optional hidden delay");
near(sampleOldTv(2.5, t, { delay: 0.5 }).pose!.scaleX, 0.012, "delayed start");
near(sampleOldTv(2.25, t, { speed: 2 }).pose!.y, sampleOldTvPose(0.5).y, "speed 2");
check(sampleOldTv(2.6, t, { speed: 2 }).phase === "hold", "speed 2 finishes early");
for (const time of [3, 5, 7.99]) check(sampleOldTv(time, t).phase === "hold", "original remains after entrance");

// Reverse exit
check(sampleOldTv(2.1, t, { mode: "exit" }).phase === "hold", "exit-only starts as original");
near(sampleOldTv(8 - 1 / 30, t, { mode: "exit" }).pose!.scaleX, 0.012, "exit ends on the dot");
near(sampleOldTv(8 - 1 / 30 - 0.5, t, { mode: "both" }).pose!.scaleY,
  sampleOldTvPose(0.5).scaleY, "exit mirrors entrance");

// Very short and very long elements
for (const duration of [0.034, 0.1, 0.5, 1, 2, 3600]) {
  for (const mode of ["enter", "exit", "both"] as const) {
    for (let i = 0; i < 20; i++) {
      const s = sampleOldTv((duration * i) / 20, { start: 0, duration }, { mode, delay: 0.02 });
      check(s.visible, `visible ${mode} ${duration}`);
    }
  }
}

// Preview and adapter
const timing = Object.freeze({ start: 2, duration: 6 });
check(sampleOldTvPreview(5).phase === "hold", "preview rests on the original");
near(sampleOldTvPreview(0.4).pose!.scaleX, sampleOldTv(2.4, timing).pose!.scaleX, "preview = timeline");
const adapted = fromStudioSettings({ type: "old-tv", mode: "both", durationMs: 800, delayMs: 100, speed: 2 })!;
check(adapted.duration === 0.8 && adapted.delay === 0.1 && adapted.speed === 2, "adapter units");
check(fromStudioSettings({ type: "zoom-swing" }) === null, "adapter ignores other animations");
throws(() => sampleOldTv(NaN, t), "rejects NaN time");
throws(() => sampleOldTv(1, t, { speed: 0 }), "rejects zero speed");
throws(() => sampleOldTv(1, t, { delay: -1 }), "rejects negative delay");

// SociaLens integration: persisted element settings, isolated preview and timeline exit.
const studioSettings = {
  animationId: STUDIO_ELEMENT_OLD_TV.id,
  durationMs: 1000,
  delayMs: 150,
  speed: 1,
  enabled: true,
};
const mappedSettings = getStudioOldTvSettings(studioSettings, true);
check(mappedSettings.mode === "both", "SociaLens animate-at-end maps to Old TV reverse exit");
near(mappedSettings.duration, 1, "SociaLens duration maps to seconds");
near(mappedSettings.delay, 0.15, "SociaLens delay maps to seconds");
near(mappedSettings.speed, 1, "SociaLens speed is preserved");
check(getStudioOldTvSettings(studioSettings, false).mode === "enter", "Old TV defaults to entrance only");
near(getStudioElementPreviewDurationMs(studioSettings, 4), 1150, "Old TV preview includes its delay");
const studioStart = sampleStudioOldTvFrame({
  settings: studioSettings,
  timelineTimeSeconds: 0.15,
  layerStartSeconds: 0,
  layerDurationSeconds: 4,
});
check(studioStart?.phase === "enter" && shouldUseOldTvCanvas(studioStart), "Studio timeline enters on the CRT dot");
const studioHold = sampleStudioOldTvFrame({
  settings: studioSettings,
  timelineTimeSeconds: 1.5,
  layerStartSeconds: 0,
  layerDurationSeconds: 4,
});
check(studioHold?.phase === "hold" && !shouldUseOldTvCanvas(studioHold), "Studio timeline restores the original source after entrance");
const studioExit = sampleStudioOldTvFrame({
  settings: studioSettings,
  animateAtEnd: true,
  timelineTimeSeconds: 3.8,
  layerStartSeconds: 0,
  layerDurationSeconds: 4,
});
check(studioExit?.phase === "exit" && shouldUseOldTvCanvas(studioExit), "Studio animate-at-end uses reverse CRT exit");
const studioDemo = sampleStudioOldTvPreview(0.4, studioSettings);
check(studioDemo.phase === "enter" && shouldUseOldTvCanvas(studioDemo), "Studio demo preview uses its own entrance clock");
check(sampleStudioOldTvPreview(1.2, studioSettings).phase === "hold", "Studio demo preview restores original image after one entrance");

// ------------------------------------------------------------------ Editor wiring regressions
const editor = readFileSync(new URL("../components/studio/StudioVideoEditor.tsx", import.meta.url), "utf8");
check(/<img crossOrigin="anonymous"[^\n]*src=\{renderedSrc\}/.test(editor), "element photos load in CORS mode");
check(/<video crossOrigin="anonymous"[^\n]*data-element-video-id/.test(editor), "element videos load in CORS mode");
check(editor.includes('console.error("Old TV preview failed"'), "preview errors are reported");
const oldTvPreviewStart = editor.indexOf("// Old TV uses the measured WebGL2 renderer");
const oldTvPreviewEnd = editor.indexOf("// Prism Wave uses the measured WebGL2 renderer", oldTvPreviewStart);
const oldTvPreviewSource = editor.slice(oldTvPreviewStart, oldTvPreviewEnd);
check(oldTvPreviewSource.includes('status === "unavailable"'), "Old TV preview rejects an unavailable renderer");

const oldTvExportStart = editor.indexOf('const oldTvSample = getElementOldTvSample(element, timelineTime)');
const oldTvExportEnd = editor.indexOf('const animationSample = getElementAnimationSample(element, timelineTime)', oldTvExportStart);
const oldTvExportSource = editor.slice(oldTvExportStart, oldTvExportEnd);
check((oldTvExportSource.match(/status === "unavailable"/g) || []).length === 2, "Old TV image and video exports reject unavailable renderer");

// ------------------------------------------------------------------ Real canvas tests

const chromium = process.env.RUN_OLD_TV_PIXEL_TESTS === "1"
  ? (() => {
      try { return createRequire(import.meta.url)("playwright").chromium; } catch { return null; }
    })()
  : null;

if (!chromium) {
  console.log(`${count} logic checks passed. PIXEL TESTS SKIPPED: Playwright not found.`);
} else {
  const source = readFileSync(new URL("../lib/studio/old-tv-animation.ts", import.meta.url), "utf8");
  const code = stripTypeScriptTypes(source).replace(/^export /gm, "");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent("<html></html>");
  await page.addScriptTag({ content: code });
  const results: Array<[string, boolean]> = await page.evaluate(`(() => {
    const out = [];
    const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const art = make(200, 400), a = art.getContext('2d'); // transparent background
    a.fillStyle = '#c33'; a.fillRect(40, 60, 60, 280);
    a.fillStyle = '#36c'; a.fillRect(100, 60, 60, 280);
    const R = new OldTvRenderer(), R2 = new OldTvRenderer();
    const timing = { start: 0, duration: 4 };
    const element = Object.freeze({ x: 50, y: 40, width: 100, height: 200 });
    const before = JSON.stringify(element);
    function draw(sample, el = element, o = {}) {
      const c = make(o.w || 220, o.h || 300), x = c.getContext('2d', { willReadFrequently: true });
      (o.renderer || R).render({ ctx: x, source: o.source || art, sourceWidth: 200, sourceHeight: 400,
        element: el, canvas: o.project || { width: c.width, height: c.height }, sample, fit: o.fit });
      return x.getImageData(0, 0, c.width, c.height).data;
    }
    const inked = d => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++; return n; };
    const diff = (p, q) => { let m = 0; for (let i = 0; i < p.length; i++) m = Math.max(m, Math.abs(p[i] - q[i])); return m; };
    const at = t => sampleOldTv(t, timing);
    const rest = draw(at(3)), plain = make(220, 300);
    plain.getContext('2d').drawImage(art, 50, 40, 100, 200);
    const direct = plain.getContext('2d').getImageData(0, 0, 220, 300).data;
    out.push(['rest equals original', diff(rest, direct) <= 3]);
    out.push(['transparent stays transparent', rest[3] === 0 && draw(at(0.5))[3] === 0]);
    out.push(['delay shows original', diff(draw(sampleOldTv(0.1, timing, { delay: 1 })), rest) === 0]);
    for (let f = 0; f <= 30; f++) out.push(['frame ' + f + ' paints something', inked(draw(at(f / 30))) > 0]);
    out.push(['dot is tiny', inked(draw(at(0))) < 60]);
    out.push(['effect really runs', diff(draw(at(0.8)), rest) > 40]);
    out.push(['preview equals export', diff(draw(at(0.6)), draw(sampleOldTvPreview(0.6), element, { renderer: R2 })) === 0]);
    for (const [w, h] of [[108, 192], [192, 108], [150, 150]]) {
      const el = { x: -30, y: -30, width: w, height: h };
      const d = draw(at(0.6), el, { w: 300, h: 300, project: { width: w, height: h } });
      let outside = 0;
      for (let y = 0; y < 300; y++) for (let x = 0; x < 300; x++) if ((x >= w || y >= h) && d[(y * 300 + x) * 4 + 3]) outside++;
      out.push(['canvas clip ' + w + 'x' + h, outside === 0 && inked(d) > 0]);
    }
    const turned = draw(at(0.6), { ...element, rotation: 90 });
    let leak = 0;
    for (let y = 0; y < 300; y++) for (let x = 0; x < 220; x++) if ((y < 88 || y > 192) && turned[(y * 220 + x) * 4 + 3]) leak++;
    out.push(['rotated box clips', leak === 0 && inked(turned) > 0]);
    const px = (d, x, y) => Array.from(d.slice((y * 220 + x) * 4, (y * 220 + x) * 4 + 4));
    out.push(['flip', px(rest, 75, 140)[0] > 150 && px(draw(at(3), { ...element, flipX: true }), 75, 140)[2] > 150]);
    const cropped = draw(at(3), { ...element, crop: { x: 100, y: 60, width: 60, height: 280 } });
    out.push(['crop', px(cropped, 55, 140)[2] > 150 && px(cropped, 55, 140)[0] < 90]);
    const contained = draw(at(3), { x: 0, y: 0, width: 200, height: 200 }, {
      w: 200, h: 200, project: { width: 200, height: 200 }, fit: 'contain',
    });
    const alphaAt = (d, x, y, stride = 200) => d[(y * stride + x) * 4 + 3];
    out.push(['contain preserves image aspect ratio', alphaAt(contained, 25, 100) === 0 && alphaAt(contained, 100, 100) > 200]);
    const full = make(200, 400); full.getContext('2d').fillRect(0, 0, 200, 400);
    out.push(['corner radius', px(draw(at(3), { ...element, cornerRadius: 30 }, { source: full }), 51, 41)[3] === 0]);
    out.push(['opacity', Math.abs(px(draw(at(3), { ...element, opacity: 0.5 }), 75, 140)[3] - 128) <= 2]);
    out.push(['skew', diff(draw(at(3), { ...element, skewX: 15 }), rest) > 100]);
    const video = new VideoFrame(art, { timestamp: 0 });
    out.push(['video frame', diff(draw(at(0.6), element, { source: video }), draw(at(0.6))) <= 6]);
    video.close();
    const noGl = new OldTvRenderer((w, h) => { const c = make(w, h), g = c.getContext.bind(c);
      c.getContext = (k, o) => k === 'webgl2' ? null : g(k, o); return c; });
    out.push(['no WebGL falls back to original', diff(draw(at(0.6), element, { renderer: noGl }), rest) <= 3]);
    const boxed = draw(at(0.6), { x: 0, y: 0, width: 200, height: 200 }, { w: 200, h: 200, project: { width: 200, height: 200 }, fit: "contain" });
    const tight = draw(at(0.6), { x: 50, y: 0, width: 100, height: 200 }, { w: 200, h: 200, project: { width: 100, height: 200 } });
    out.push(["effect follows picture, not letterbox", diff(boxed, tight) <= 1]);
    const status = (r, t) => r.render({ ctx: make(220, 300).getContext("2d"), source: art, sourceWidth: 200, sourceHeight: 400, element, canvas: { width: 220, height: 300 }, sample: at(t) });
    out.push(["render status", status(R, 0.5) === "animated" && status(R, 3) === "static" && status(noGl, 0.5) === "unavailable"]);
    out.push(['element unchanged', JSON.stringify(element) === before]);
    R.dispose();
    out.push(['rebuilds after dispose', diff(draw(at(3)), rest) === 0 && inked(draw(at(0.6))) > 0]);
    return out;
  })()`);
  // Cross-origin media test, analogous to signed storage URLs.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const serve = () => new Promise<ReturnType<typeof createServer>>((resolve) => {
    const server = createServer((req, res) => {
      const isImage = req.url!.startsWith("/a.png");
      res.writeHead(200, { "content-type": isImage ? "image/png" : "text/html", "access-control-allow-origin": "*" });
      res.end(isImage ? png : "<html></html>");
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
  const [site, storage] = [await serve(), await serve()];
  const port = (server: typeof site) => (server.address() as { port: number }).port;
  await page.goto(`http://127.0.0.1:${port(site)}/`);
  await page.addScriptTag({ content: code });
  results.push(...(await page.evaluate(`(async () => {
    const render = async (cors) => {
      const image = new Image(); if (cors) image.crossOrigin = "anonymous";
      image.src = "http://127.0.0.1:${port(storage)}/a.png?" + cors; await image.decode();
      const c = document.createElement("canvas"); c.width = c.height = 20;
      try { return new OldTvRenderer().render({ ctx: c.getContext("2d"), source: image, sourceWidth: 1, sourceHeight: 1,
        element: { x: 0, y: 0, width: 20, height: 20 }, canvas: { width: 20, height: 20 }, sample: sampleOldTvPreview(0.6) }); }
      catch (error) { return error.name; }
    };
    return [["cross-origin without CORS rejected", await render(false) === "SecurityError"],
      ["cross-origin with CORS animates", await render(true) === "animated"]];
  })()`) as Array<[string, boolean]>));
  site.close(); storage.close();
  await browser.close();
  for (const [name, ok] of results) check(ok, name);
  console.log(`All ${count} checks passed, including ${results.length} Chromium pixel checks.`);
}