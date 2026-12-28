import { readFileSync } from "node:fs";
import {
  PRISM_WAVE_DEFAULTS, getPrismWaveFitRect, samplePrismWave, samplePrismWavePreview,
} from "../lib/studio/prism-wave-animation.ts";
import {
  STUDIO_ELEMENT_PRISM_WAVE, getStudioElementPreviewDurationMs,
  sampleStudioPrismWaveFrame, sampleStudioPrismWavePreview, shouldUsePrismWaveCanvas,
} from "../lib/studio/element-animation.ts";

let count = 0;
function check(value: boolean, message: string): void {
  count++;
  if (!value) throw new Error("FAILED: " + message);
}
function near(a: number, b: number, message: string, epsilon = 1e-6): void {
  check(Math.abs(a - b) <= epsilon, message + ": got " + a + ", expected " + b);
}

check(STUDIO_ELEMENT_PRISM_WAVE.id === "prism-wave", "stable animation id");
check(STUDIO_ELEMENT_PRISM_WAVE.name === "Prism Wave", "user-facing name");

check(PRISM_WAVE_DEFAULTS.duration === 0.7, "reference 0.7 second duration");

// Geometry regression: all source aspect ratios stay inside a full-size
// element frame. The output canvas must never shrink to the picture rectangle.
const portraitFit = getPrismWaveFitRect(400, 400, 900, 1600, "contain");
near(portraitFit.x, 87.5, "portrait content is centered horizontally");
near(portraitFit.y, 0, "portrait content touches top and bottom");
near(portraitFit.width, 225, "portrait source keeps its aspect ratio");
near(portraitFit.height, 400, "portrait source fills frame height");
const landscapeFit = getPrismWaveFitRect(600, 900, 1600, 900, "contain");
near(landscapeFit.x, 0, "landscape content touches left and right");
near(landscapeFit.y, 281.25, "landscape content is centered vertically");
near(landscapeFit.width, 600, "landscape width is preserved");
near(landscapeFit.height, 337.5, "landscape aspect ratio is preserved");
const squareFit = getPrismWaveFitRect(500, 300, 1000, 1000, "contain");
near(squareFit.x, 100, "square source gets symmetric horizontal margins");
near(squareFit.y, 0, "square source fills height");
const fillFit = getPrismWaveFitRect(600, 400, 900, 1600, "fill");
check(fillFit.x === 0 && fillFit.y === 0 && fillFit.width === 600 && fillFit.height === 400, "fill uses the complete element frame");


const timing = { start: 2, duration: 5 };
const entering = samplePrismWave(2, timing);
check(entering.phase === "enter" && entering.visible, "starts with entrance");
near(entering.progress!, 0, "entrance starts at zero");
near(samplePrismWave(2.35, timing).progress!, 0.5, "entrance midpoint");
check(samplePrismWave(2.7, timing).phase === "hold", "settles after entrance");
check(samplePrismWave(1.9, timing).phase === "hidden", "hidden before layer start");

const bothStart = samplePrismWave(2, timing, { mode: "both" });
const bothExit = samplePrismWave(6.65, timing, { mode: "both" });
check(bothStart.phase === "enter", "Both starts on enter");
check(bothExit.phase === "exit", "Both plays on exit");
near(bothExit.progress!, 0.45, "exit runs the transition in reverse", 0.02);
check(samplePrismWave(7.0, timing, { mode: "both" }).phase === "hidden", "hidden after layer end");

const delayed = samplePrismWave(2.2, timing, { delay: 0.4 });
check(delayed.phase === "delay" && delayed.progress === null, "delay keeps original content");
near(samplePrismWave(2.4, timing, { delay: 0.4 }).progress!, 0, "delay shifts entrance start");
near(samplePrismWave(2.175, timing, { speed: 2 }).progress!, 0.5, "speed scales transition duration");
check(samplePrismWavePreview(0.35).phase === "enter", "private preview clock enters");
check(samplePrismWavePreview(1.0).phase === "hold", "private preview settles");
check(shouldUsePrismWaveCanvas(bothStart), "active wave uses dedicated canvas");
check(!shouldUsePrismWaveCanvas(samplePrismWave(2.8, timing)), "resting frame uses original source");

const settings = { animationId: STUDIO_ELEMENT_PRISM_WAVE.id, durationMs: 700, delayMs: 0, speed: 1, intensity: 1, enabled: true };
const timelineStart = sampleStudioPrismWaveFrame({
  settings, animateAtEnd: true, timelineTimeSeconds: 0, layerStartSeconds: 0, layerDurationSeconds: 4,
});
const timelineExit = sampleStudioPrismWaveFrame({
  settings, animateAtEnd: true, timelineTimeSeconds: 3.65, layerStartSeconds: 0, layerDurationSeconds: 4,
});
check(timelineStart?.phase === "enter", "SociaLens timeline applies enter");
check(timelineExit?.phase === "exit", "SociaLens timeline applies exit when enabled");
check(sampleStudioPrismWavePreview(0.3, settings).phase === "enter", "SociaLens private preview");
check(sampleStudioPrismWavePreview(1, settings).phase === "hold", "preview returns to original");
near(getStudioElementPreviewDurationMs(settings, 4), 700, "preview uses stored 0.7 second timing");

const editor = readFileSync(new URL("../components/studio/StudioVideoEditor.tsx", import.meta.url), "utf8");
check(editor.includes("new PrismWaveRenderer()"), "dedicated preview and export renderers are connected");
check(editor.includes('data-element-prism-wave-canvas'), "image/video overlay canvas is mounted");
check(editor.includes("exportPrismWaveRenderer.render"), "MP4 export renders the shader effect");
check(editor.includes("data-element-prism-wave-canvas"), "preview mounts a full-element canvas");
check(editor.includes('if (status === "unavailable") throw new Error("Prism Wave'), "export rejects a skipped effect");
const renderer = readFileSync(new URL("../lib/studio/prism-wave-animation.ts", import.meta.url), "utf8");
check(renderer.includes("gl.TRIANGLE_STRIP, 0, 4"), "renderer uses an explicit full-screen quad");
check(renderer.includes("textureSize(image, 0)"), "shader calculates texel-safe UV margins");

check(renderer.includes("float noiseLarge = fbm(") && renderer.includes("float noiseSmall = fbm("), "shader uses layered moving FBM turbulence");
check(renderer.includes("float waveFront = mix(-0.035, 1.075, easedProgress)"), "wavefront expands through the full source");
check(renderer.includes("float innerRidge") && renderer.includes("float outerRidge"), "wave contains layered companion ridges");
check(renderer.includes("float dodge = clamp(waveBand * 0.48"), "wave uses a controlled glow-dodge crest");
check(renderer.includes("horizontalEdgeGuard = smoothstep(0.0, 0.10, localUv.x)") && renderer.includes("1.0 - localUv.x"), "left and right edges get a smooth protection zone");
check(renderer.includes("vec2 warpedLocal = localUv;") && renderer.includes("float chroma = waveBand * 0.018 * intensity * horizontalEdgeGuard;") && renderer.includes("color = mix(original.rgb, color, horizontalEdgeGuard)"), "source geometry stays full-size while chroma and colour fade back to the original at both sides");
check(renderer.includes("uniform sampler2D image;") && !renderer.includes("u_texB"), "effect keeps the original single image instead of dissolving between images");
check(renderer.includes("ctx.drawImage(image, -element.width / 2, -element.height / 2, element.width, element.height)"), "shader output composites at the full element size");
check(renderer.includes("boundsMin + redLocal * boundsSize") && renderer.includes("boundsMin + blueLocal * boundsSize"), "RGB split is bounded to the original picture");
console.log("Prism Wave: " + count + " checks passed.");
