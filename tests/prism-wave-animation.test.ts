import { readFileSync } from "node:fs";
import {
  PRISM_WAVE_DEFAULTS, samplePrismWave, samplePrismWavePreview,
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
check(editor.includes('if (status === "unavailable") throw new Error("Prism Wave'), "export rejects a skipped effect");
console.log("Prism Wave: " + count + " checks passed.");
