export function buildBriaAnimeCustomizeInstruction(preserveTransparentBackground: boolean): string {
  return [
    'Transform image 1 into a polished, high-quality 2D anime-style illustration, using image 2 strictly as the visual Anime style reference.',
    'Image 1 is the only subject source. Preserve the same person, character, object or product identity, recognizable facial features, hairstyle, expression, clothing design, pose, silhouette, proportions, orientation, camera view, crop and composition. Never replace the subject with the character or subject shown in image 2.',
    'Image 2 defines only the Anime art direction. Follow its anime visual language: clean confident line art, expressive but identity-faithful facial rendering, stylized eyes that retain the source person’s recognizable look, controlled cel shading, smooth colour transitions where appropriate, crisp highlights, coherent colour palette, polished anime illustration finish and matching detail level.',
    'Redraw the complete visible subject consistently in the reference Anime style. Convert photorealistic details into coherent anime illustration details; do not leave photographic patches, apply a simple colour filter, or create a sticker outline around an otherwise unchanged photo.',
    'Keep the source subject recognizable. Do not change the number of people, age presentation, gender presentation, hairstyle, outfit, pose, anatomy, important accessories or product design. Do not invent extra characters, props or decorative objects.',
    'Keep the output canvas exactly the same width, height, framing and aspect ratio as image 1. Keep the subject at the same relative scale and position.',
    preserveTransparentBackground
      ? 'Image 1 has a transparent background. Preserve genuine alpha transparency around the complete Anime illustration. Do not add paper, white, black, checkerboard, a background scene, floor, frame or solid backdrop. All line art, colours, hair strands and subject edges must remain cleanly visible over transparency.'
      : 'Preserve the original background content and composition. Apply the Anime illustration treatment consistently without inventing a new scene or changing the existing backdrop.',
    'Do not add text, captions, watermark, frame, border, logo, speech bubbles or decorative effects unless they already exist in image 1.',
  ].join('\n\n')
}
