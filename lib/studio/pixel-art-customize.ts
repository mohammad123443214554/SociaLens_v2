export function buildBriaPixelArtCustomizeInstruction(preserveTransparentBackground: boolean): string {
  return [
    'Transform image 1 into a polished, professional pixel-art illustration, using image 2 strictly as the visual Pixel Art style reference.',
    'Image 1 is the only subject source. Preserve the same person, character, object or product identity, recognizable features, silhouette, pose, proportions, orientation, camera view, crop and composition. Never replace the subject with the subject shown in image 2.',
    'Image 2 defines only the pixel-art visual treatment. Match its pixel scale, pixel cluster sizes, hard-edged block construction, outline style, limited colour palette, stepped light and shadow ramps, highlight placement, dithering technique, contrast and retro game-art finish. Do not copy the subject, objects or composition from image 2.',
    'Rebuild the complete visible subject consistently from deliberate square pixel clusters. Use crisp grid-aligned edges and clearly separated colour blocks. Keep one coherent pixel scale across the subject, with intentional smaller clusters only for fine recognizable details. Use controlled palette reduction and clean stepped shading; dithering must be intentional and restrained, never random visual noise.',
    'Avoid anti-aliased or smoothed edges, vector-like curves, photographic patches, soft blur, gradients that erase the pixel structure, painterly brush strokes, or a simple pixel filter over an otherwise unchanged photograph. The result must read as genuine hand-crafted pixel art.',
    'Keep the original subject recognizable. Do not change the number of people, character identity, hairstyle, outfit, expression, pose, anatomy, accessories or product design. Do not invent additional objects, characters, props, scenery or game-interface elements.',
    'Keep the output canvas exactly the same width, height, framing and aspect ratio as image 1. Keep the subject at the same relative scale and position.',
    preserveTransparentBackground
      ? 'Image 1 has a transparent background. Preserve genuine alpha transparency around the complete pixel-art subject. Do not add a solid background, floor, platform, scene, paper, white, black or checkerboard backdrop. Keep the silhouette crisp and pixel-aligned against transparency.'
      : 'Preserve the original background content and composition, converting visible scene details to the same coherent pixel-art rendering without inventing a new backdrop.',
    'Do not add text, captions, watermark, frame, border, logo, score, health bar, speech bubble or decorative elements unless they already exist in image 1.',
  ].join('\n\n')
}
