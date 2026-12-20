export const BRIA_BACKGROUND_REPLACE_PATH = '/v2/image/edit/replace_background'
export const BRIA_BACKGROUND_REPLACE_MAX_PROMPT_LENGTH = 1_200
export const BRIA_BACKGROUND_REPLACE_MODE = 'fibo2' as const

/**
 * Bria Replace Background accepts English prompts. This art direction makes
 * the requested change explicit and repeatedly locks the foreground subject.
 * Fibo2 then generates the new scene and places the original foreground back.
 */
export function buildBriaBackgroundReplacePrompt(userPrompt: string): string {
  const requestedBackground = userPrompt.trim().replace(/\s+/g, ' ')
  if (requestedBackground.length < 3 || requestedBackground.length > BRIA_BACKGROUND_REPLACE_MAX_PROMPT_LENGTH) {
    throw new RangeError('Enter a background description between 3 and 1,200 characters.')
  }

  return [
    'Replace only the background of the supplied photograph with this requested scene: ' + requestedBackground + '.',
    'Keep every original foreground subject unchanged. Preserve each person or object identity, face and facial features, skin tone, hair, body shape, pose, hands, clothing, accessories, product details, edges and proportions exactly as in the source wherever possible.',
    'Do not beautify, restyle, regenerate, retouch, redraw, duplicate, remove, move, resize or crop the foreground subject. Do not add objects that overlap or cover the subject.',
    'Create a photorealistic, visually coherent background with natural perspective, correct scale, realistic depth, matching camera viewpoint and believable environmental lighting.',
    'Blend the preserved subject naturally into the new scene with subtle, physically consistent ambient light, reflections and contact shadows only where needed. Do not change the subject lighting or colours unnecessarily.',
    'Keep the original image aspect ratio, composition, camera framing and output dimensions. Fill the full background edge to edge with no borders, text, watermark, frame, empty cutout areas or artificial transparency.',
  ].join(' ')
}
