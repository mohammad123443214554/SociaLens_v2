export function buildBriaThreeDCustomizeInstruction(preserveTransparentBackground: boolean): string {
  return [
    'Transform image 1 into a polished 3D-rendered version, using image 2 strictly as the visual 3D style reference.',
    'Image 1 is the only subject source. Preserve the exact same object, character, person, product, silhouette, pose, proportions, expression, orientation, camera view, crop and composition. Never replace the subject or copy the subject matter from image 2.',
    'Image 2 defines only the 3D visual treatment. Follow its 3D design language: dimensional geometry, volume and depth, surface finish, material response, texture, colour palette, edge softness, sculpting/detail level, lighting direction, highlights, reflections and shadow style.',
    'Re-render the complete visible subject consistently as a coherent 3D object/character. Create believable volume, depth, form shading, material highlights and natural contact shading. Avoid flat 2D fills, sticker-like outlines, pencil strokes or photorealistic patches that conflict with the reference.',
    'Retain all recognizable details and identity from image 1. Do not change its pose, anatomy, product design or important features. Do not invent extra accessories or objects.',
    'Keep the output canvas exactly the same width, height, framing and aspect ratio as image 1. Keep the subject at the same relative scale and position.',
    preserveTransparentBackground
      ? 'Image 1 has a transparent background. Preserve genuine alpha transparency around the complete 3D subject. Do not add a floor, pedestal, environment, horizon, paper, white/black/checkerboard background or solid backdrop. Lighting and shadows must remain attached to the subject and must not create an opaque background.'
      : 'Preserve the original background content and composition. Apply the 3D treatment to the subject without inventing a new scene or changing the original backdrop.',
    'Do not add text, captions, watermark, frame, border, logo or decorative elements unless they already exist in image 1.',
  ].join('\\n\\n')
}
