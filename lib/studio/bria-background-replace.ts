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
    'Replace only the background with this requested scene: ' + requestedBackground + '.',
    'Preserve every original foreground subject exactly, including each person or object identity, face, facial features, hair, body, pose, hands, clothing, accessories, colours, details and edges. Do not regenerate, retouch, move, resize, crop or alter the subject.',
    'Create a photorealistic environment with coherent depth, natural perspective, the same camera angle and believable lighting, reflections and contact shadows.',
    'Keep the original composition, framing, aspect ratio and dimensions. Fill the entire background edge to edge. Do not add text, logos, borders, watermarks or objects over the subject.',
  ].join(' ')
}
