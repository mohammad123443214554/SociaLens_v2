export function buildBriaTextArtCustomizeInstruction(preserveTransparentBackground: boolean): string {
  return [
    'Transform image 1 into a refined, professional Text Art (typographic illustration) artwork, using image 2 strictly as the visual Text Art style reference.',
    'Image 1 is the only subject source. Preserve the exact recognizable person, character, object or product identity, silhouette, pose, proportions, orientation, camera view, crop and composition. Never replace the subject with the subject shown in image 2.',
    'Image 2 defines only the typographic art direction. Match its typography character, letter and word shapes, font personality, glyph scale, text density, spacing, alignment, layering, colour palette, contrast, rhythm and overall typographic composition. Do not copy its subject, exact words, logos, symbols or layout content.',
    'Construct the subject itself from carefully arranged typography: real letterforms, words, short text fragments, numbers and typographic glyphs should form the contours, major shapes, surface details, highlights and shadows. Shape the text to follow the original subject anatomy and contours. Use a deliberate hierarchy of larger and smaller glyphs, controlled line spacing, varied weights and carefully placed clusters so the subject remains immediately recognizable.',
    'The text must be part of the illustration, not a caption placed over a photograph. Rebuild the complete visible subject consistently as typographic artwork. Do not leave photographic patches, and do not merely add a few words, labels or a text overlay to the unchanged source image.',
    'Keep the typographic treatment coherent and intentional. Use legible words or consistent letter-pattern fragments where they improve the artwork; avoid random scrambled characters, noisy microtext, tangled letter collisions, unreadable clutter or arbitrary text that obscures the subject.',
    'Preserve the number of people and all important identity cues, facial features, hairstyle, outfit, expression, pose, anatomy, accessories and product details. Do not invent new people, objects, props, scenery or decorative elements.',
    'Keep the output canvas exactly the same width, height, framing and aspect ratio as image 1. Keep the subject at the same relative scale and position.',
    preserveTransparentBackground
      ? 'Image 1 has a transparent background. Preserve genuine alpha transparency around the complete typographic subject. Do not add a solid background, paper, canvas, page, floor, scene, white, black or checkerboard backdrop. Keep every letterform and word fragment inside the original subject silhouette, with the surrounding area genuinely transparent.'
      : 'Preserve the original background content and composition. Apply the Text Art treatment to the subject without inventing a new scene or changing the background layout.',
    'Do not add text outside the artwork, captions, watermark, frame, border, signature or extra logo. Any typography must belong to the Text Art construction of the original subject.',
  ].join('\n\n')
}
