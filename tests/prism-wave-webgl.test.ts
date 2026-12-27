import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
let chromium: any = null;
try {
  chromium = require("playwright").chromium;
} catch {
  // Local runs may omit Playwright; GitHub Actions installs it explicitly.
}

function shaderSource(source: string, name: string): string {
  const declaration = "const " + name + " = [";
  const start = source.indexOf(declaration);
  if (start < 0) throw new Error("Could not locate " + name);
  const bodyStart = start + declaration.length;
  const end = source.indexOf('].join("\\n");', bodyStart);
  if (end < 0) throw new Error("Could not find the end of " + name);
  const encodedLines = source.slice(bodyStart, end).split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.endsWith(",") ? line.slice(0, -1) : line);
  if (encodedLines.length === 0) throw new Error("Could not parse " + name);
  return encodedLines.map((literal) => JSON.parse(literal) as string).join("\n");
}

test("Prism Wave WebGL2 shader compiles and preserves full-frame pixels", async (t) => {
  if (!chromium) {
    t.skip("Playwright is installed only in CI for browser-pixel validation");
    return;
  }

  const source = readFileSync(new URL("../lib/studio/prism-wave-animation.ts", import.meta.url), "utf8");
  const vertexSource = shaderSource(source, "VERTEX_SHADER");
  const fragmentSource = shaderSource(source, "FRAGMENT_SHADER");
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
  });

  try {
    const page = await browser.newPage();
    await page.setContent("<!doctype html><html><body><canvas id='stage'></canvas></body></html>");
    const result = await page.evaluate(({ vertexSource, fragmentSource }) => {
      const canvas = document.querySelector<HTMLCanvasElement>("#stage")!;
      const gl = canvas.getContext("webgl2", {
        alpha: true, premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true,
      });
      if (!gl) throw new Error("WebGL2 is unavailable in the CI browser");

      const compile = (type: number, shaderText: string) => {
        const shader = gl.createShader(type);
        if (!shader) throw new Error("Could not allocate WebGL shader");
        gl.shaderSource(shader, shaderText);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          const message = gl.getShaderInfoLog(shader) || "unknown shader compile error";
          gl.deleteShader(shader);
          throw new Error(message);
        }
        return shader;
      };

      const vertex = compile(gl.VERTEX_SHADER, vertexSource);
      const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
      const program = gl.createProgram();
      if (!program) throw new Error("Could not allocate WebGL program");
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || "shader link failed");
      }
      gl.useProgram(program);

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, "position");
      if (position < 0) throw new Error("Vertex position attribute is missing");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(program, "image"), 0);

      const bounds = gl.getUniformLocation(program, "imageBounds");
      const progress = gl.getUniformLocation(program, "progress");
      const intensity = gl.getUniformLocation(program, "intensity");
      if (!bounds || !progress || !intensity) throw new Error("Required Prism Wave uniforms are missing");
      gl.uniform4f(bounds, 0, 0, 1, 1);
      gl.uniform1f(intensity, 1);

      // WebGL readPixels rows are bottom-up; Canvas/source test bytes are top-down.
      // Compare in the same orientation to distinguish real shader changes from row order.
      const toReadbackOrder = (pixels: Uint8Array, width: number, height: number) => {
        const ordered = new Uint8Array(pixels.length);
        const rowBytes = width * 4;
        for (let y = 0; y < height; y++) {
          const sourceStart = (height - 1 - y) * rowBytes;
          ordered.set(pixels.subarray(sourceStart, sourceStart + rowBytes), y * rowBytes);
        }
        return ordered;
      };
      const maxDiff = (a: Uint8Array, b: Uint8Array) => {
        let result = 0;
        for (let i = 0; i < a.length; i++) result = Math.max(result, Math.abs(a[i]! - b[i]!));
        return result;
      };
      const changedPixels = (a: Uint8Array, b: Uint8Array) => {
        let count = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (Math.max(
            Math.abs(a[i]! - b[i]!),
            Math.abs(a[i + 1]! - b[i + 1]!),
            Math.abs(a[i + 2]! - b[i + 2]!),
          ) > 5) count++;
        }
        return count;
      };

      const cases = [[256, 256], [160, 256], [256, 160]];
      const summaries: Array<{ width: number; height: number; changed: number; endpointDiff: number; alphaMismatch: number; sideEdgeMaxDiff: number }> = [];
      for (const [width, height] of cases) {
        canvas.width = width!;
        canvas.height = height!;
        gl.viewport(0, 0, width!, height!);
        const sourcePixels = new Uint8Array(width! * height! * 4);
        for (let y = 0; y < height!; y++) {
          for (let x = 0; x < width!; x++) {
            const index = (y * width! + x) * 4;
            const checker = ((Math.floor(x / 12) + Math.floor(y / 12)) % 2) * 72;
            const transparent = x < 8 && y < 8;
            sourcePixels[index] = transparent ? 0 : Math.round((x / Math.max(1, width! - 1)) * 175 + checker);
            sourcePixels[index + 1] = transparent ? 0 : Math.round((y / Math.max(1, height! - 1)) * 175 + checker * 0.5);
            sourcePixels[index + 2] = transparent ? 0 : 230 - Math.round((x / Math.max(1, width! - 1)) * 125);
            sourcePixels[index + 3] = transparent ? 0 : 255;
          }
        }
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width!, height!, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourcePixels);

        const render = (value: number) => {
          gl.uniform1f(progress, value);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          const output = new Uint8Array(sourcePixels.length);
          gl.readPixels(0, 0, width!, height!, gl.RGBA, gl.UNSIGNED_BYTE, output);
          return output;
        };
        const expectedReadback = toReadbackOrder(sourcePixels, width!, height!);
        const start = render(0);
        const middle = render(0.5);
        const end = render(1);
        let alphaMismatch = 0;
        for (let i = 3; i < expectedReadback.length; i += 4) {
          if (expectedReadback[i] !== middle[i]) alphaMismatch++;
        }

        // Across the whole animation, the extreme left/right pixel columns
        // must remain the original image. This catches the user's side-cropping bug.
        let sideEdgeMaxDiff = 0;
        for (const frameProgress of [0.12, 0.28, 0.5, 0.72, 0.88]) {
          const frame = render(frameProgress);
          for (let y = 0; y < height!; y++) {
            for (const x of [0, width! - 1]) {
              const pixel = (y * width! + x) * 4;
              if (expectedReadback[pixel + 3] === 0) continue;
              for (let channel = 0; channel < 3; channel++) {
                sideEdgeMaxDiff = Math.max(
                  sideEdgeMaxDiff,
                  Math.abs(expectedReadback[pixel + channel]! - frame[pixel + channel]!),
                );
              }
            }
          }
        }

        summaries.push({
          width: width!, height: height!,
          changed: changedPixels(expectedReadback, middle),
          endpointDiff: Math.max(maxDiff(expectedReadback, start), maxDiff(expectedReadback, end)),
          alphaMismatch,
          sideEdgeMaxDiff,
        });
      }
      const error = gl.getError();
      return { summaries, error, version: gl.getParameter(gl.VERSION) };
    }, { vertexSource, fragmentSource });

    console.log("Prism Wave WebGL2 pixel measurements:", JSON.stringify(result));
    if (result.error !== 0) throw new Error("WebGL reported error " + result.error);
    for (const item of result.summaries) {
      if (item.changed < 100) throw new Error(`Wave was not visible at ${item.width}x${item.height}: ${item.changed} changed pixels`);
      if (item.endpointDiff > 1) throw new Error(`Wave did not settle back to original at ${item.width}x${item.height}`);
      if (item.alphaMismatch !== 0) throw new Error(`Wave changed the source alpha at ${item.width}x${item.height}`);
      if (item.sideEdgeMaxDiff > 2) throw new Error(`Wave cut left/right edge pixels at ${item.width}x${item.height}: max diff ${item.sideEdgeMaxDiff}`);
    }
    console.log("Prism Wave WebGL2 pixel checks passed, including protected left/right edges:", JSON.stringify(result));
  } finally {
    await browser.close();
  }
});
