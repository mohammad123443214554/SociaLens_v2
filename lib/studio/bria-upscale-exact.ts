export const BRIA_UPSCALE_EXACT_PATH = '/v2/image/upscale/exact'
export const BRIA_UPSCALE_FACTOR = 2
// A conservative value for soft sources: Bria draws more detail while remaining
// constrained by the source's effective resolution.
export const BRIA_UPSCALE_INPUT_SHARPNESS = 0.65
export const BRIA_UPSCALE_MAX_OUTPUT_PIXELS = 70_000_000
