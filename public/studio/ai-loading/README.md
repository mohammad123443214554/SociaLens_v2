# Aperonix Studio AI loading animation

Place the final transparent 7-second WebM video at this exact path:

`public/studio/ai-loading/aperonix-ai-loading.webm`

Expected asset:
- WebM with VP9 alpha (real transparency, not a baked black background)
- 1:1 square composition
- Trimmed to the stable middle section from 00:02 to 00:09 of the original 12-second source
- Approximately 7 seconds; the Studio player loops it while processing

Do not rename the file. The shared loader references this path in:
`components/studio/StudioAIParticleLoader.tsx`

Until the video is added, the loader gracefully falls back to the existing Aperonix logo animation.
