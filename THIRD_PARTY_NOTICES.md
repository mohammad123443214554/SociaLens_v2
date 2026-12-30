# Third-party notices

## fu-nk-labo/montagem-remotion-kit — Phonk Beat animation

SociaLens Studio's Phonk Beat animation ports beat timing and motion formulas from the following MIT-licensed project:

- Repository: https://github.com/fu-nk-labo/montagem-remotion-kit
- Source files: `src/lib/beat.ts`, `src/compositions/MontagemVisualizer.tsx`, `src/components/BeatImage.tsx`, and `src/components/Flash.tsx`
- Adaptation: original beat pulse, bar pulse, shake, scale, rotation, and flash equations are retained. Pixel offsets are normalised to the selected Studio element's size, and zoom extends beyond the layer box while remaining clipped to the output canvas.

MIT License

Copyright (c) 2026 montagem-remotion-kit contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## gl-transitions/gl-transitions — Ripple distortion shader

SociaLens Studio's Ripple element animation adapts the concentric displacement formula from the MIT-licensed GL Transitions Ripple shader:

- Repository: https://github.com/gl-transitions/gl-transitions
- Source: `transitions/ripple.glsl`
- Author: gre
- Adaptation: the original radial sine offset and `smoothstep(0.2, 1.0, progress)` settling curve are retained. The same element texture is used as both transition inputs, creating a single-image ripple that returns to its original appearance.

MIT License

Copyright (c) 2017-present gl-transitions contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
