export function buildBriaDrawingCustomizeInstruction(preserveTransparentBackground: boolean): string {
  return [
    'Transform image 1 into a polished hand-made drawing/illustration, using image 2 strictly as the visual Drawing style reference.',
    'Image 1 is the only subject source. Keep the exact same object, character, product, person, silhouette, pose, proportions, orientation, camera view, crop and composition. Never replace the subject with anything shown in image 2.',
    'Image 2 defines only the Drawing appearance. Closely follow its drawing medium and visual language: line character, contour weight, colour palette (if present), fill treatment, stroke texture, shading, highlights, detail density and finish. Interpret the reference as a drawing, not as a pencil-only sketch unless the sample itself is pencil drawing.',
    'Redraw the whole visible subject consistently in the reference Drawing style. Preserve its identity and all important features, but do not leave photorealistic regions or apply a flat colour overlay.',
    'Keep the output canvas exactly the same width, height, framing and aspect ratio as image 1.',
    preserveTransparentBackground
      ? 'Image 1 has a transparent background. Preserve genuine alpha transparency around the complete drawn subject. Do not add paper, white, black, checkerboard, a canvas texture or any solid backdrop. Keep all drawing strokes, fills and subject details visible over transparency.'
      : 'Preserve the original background content and composition; apply the Drawing treatment without introducing a new scene or backdrop.',
    'Do not add text, captions, watermark, frame, border, extra objects, characters or decorative elements unless they already exist in image 1.',
  ].join('\\n\\n')
}
