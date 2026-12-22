export function buildBriaOneLineCustomizeInstruction(preserveTransparentBackground: boolean): string {
  return [
    'Transform image 1 into an elegant, professional One Line (continuous-line drawing) illustration, using image 2 strictly as the visual One Line style reference.',
    'Image 1 is the only subject source. Preserve the exact recognizable person, character, object or product identity, silhouette, pose, proportions, orientation, camera view, crop and composition. Never replace it with the character or subject shown in image 2.',
    'Image 2 defines only the line-art treatment. Match its clean flowing contour language, smooth connected strokes, line weight, rounded joins, curves, stroke density, negative-space balance, stroke colour, contrast and overall minimal continuous-drawing aesthetic. Do not copy the reference subject, face, objects, character details or composition.',
    'Reconstruct the complete subject with a graceful continuous flowing line wherever practical. Prefer one unbroken path; when complex details genuinely require it, use only a small number of intentional connected strokes that still read as one cohesive One Line drawing. Let the line travel naturally around the outer silhouette and through the essential internal features, with smooth turns, deliberate overlaps and controlled crossings.',
    'Use line work rather than filled illustration shapes. Keep the drawing minimal and readable: no broad solid fills, no painterly shading, no pencil hatching, no sketch scribbles, no pixel blocks, no photorealistic patches and no unrelated decorative marks. Vary line thickness only subtly and in the same restrained way as the style reference.',
    'Preserve all essential identity cues and details from image 1, including the number of people, facial features, hairstyle, outfit, expression, pose, anatomy, accessories and product design. Simplify only details that cannot be expressed cleanly with continuous lines; never change the subject.',
    'Keep the output canvas exactly the same width, height, framing and aspect ratio as image 1. Keep the subject at the same relative scale and position.',
    preserveTransparentBackground
      ? 'Image 1 has a transparent background. Preserve genuine alpha transparency around and between the One Line strokes. Do not add a black or white background, paper, canvas, page, floor, scene or checkerboard backdrop. Keep only the line illustration visible, with all surrounding empty areas genuinely transparent. Match the reference stroke colour, which is white, while keeping it visible over transparency.'
      : 'Preserve the original background content and composition. Draw the subject in the One Line style without replacing the existing background or adding a new scene.',
    'Do not add text, captions, watermark, frame, border, signature, logo or extra objects.',
  ].join('\n\n')
}
