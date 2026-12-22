export function isSketchCustomizedAssetName(name: string): boolean {
  const baseName = name.replace(/\.[^.]+$/, '')
  return /-sketch$/i.test(baseName)
}

export function createSketchCustomizedAssetName(name: string): string {
  const baseName = name.replace(/\.[^.]+$/, '') || 'studio-element'
  const originalName = /-sketch$/i.test(baseName) ? baseName : baseName + '-sketch'
  return originalName + '.png'
}

export function isDrawingCustomizedAssetName(name: string): boolean {
  const baseName = name.replace(/\.[^.]+$/, '')
  return /-drawing$/i.test(baseName)
}

export function createDrawingCustomizedAssetName(name: string): string {
  const baseName = name.replace(/\.[^.]+$/, '') || 'studio-element'
  const originalName = /-drawing$/i.test(baseName) ? baseName : baseName + '-drawing'
  return originalName + '.png'
}

export function isThreeDCustomizedAssetName(name: string): boolean {
  const baseName = name.replace(/\.[^.]+$/, '')
  return /-3d$/i.test(baseName)
}

export function createThreeDCustomizedAssetName(name: string): string {
  const baseName = name.replace(/\.[^.]+$/, '') || 'studio-element'
  const originalName = /-3d$/i.test(baseName) ? baseName : baseName + '-3d'
  return originalName + '.png'
}

export function isAnimeCustomizedAssetName(name: string): boolean {
  const baseName = name.replace(/\.[^.]+$/, '')
  return /-anime$/i.test(baseName)
}

export function createAnimeCustomizedAssetName(name: string): string {
  const baseName = name.replace(/\.[^.]+$/, '') || 'studio-element'
  const originalName = /-anime$/i.test(baseName) ? baseName : baseName + '-anime'
  return originalName + '.png'
}

export function isPixelArtCustomizedAssetName(name: string): boolean {
  const baseName = name.replace(/\.[^.]+$/, '')
  return /-pixel-art$/i.test(baseName)
}

export function createPixelArtCustomizedAssetName(name: string): string {
  const baseName = name.replace(/\.[^.]+$/, '') || 'studio-element'
  const originalName = /-pixel-art$/i.test(baseName) ? baseName : baseName + '-pixel-art'
  return originalName + '.png'
}

export function isTextArtCustomizedAssetName(name: string): boolean {
  const baseName = name.replace(/\.[^.]+$/, '')
  return /-text-art$/i.test(baseName)
}

export function createTextArtCustomizedAssetName(name: string): string {
  const baseName = name.replace(/\.[^.]+$/, '') || 'studio-element'
  const originalName = /-text-art$/i.test(baseName) ? baseName : baseName + '-text-art'
  return originalName + '.png'
}

export function isOneLineCustomizedAssetName(name: string): boolean {
  const baseName = name.replace(/\.[^.]+$/, '')
  return /-one-line$/i.test(baseName)
}

export function createOneLineCustomizedAssetName(name: string): string {
  const baseName = name.replace(/\.[^.]+$/, '') || 'studio-element'
  const originalName = /-one-line$/i.test(baseName) ? baseName : baseName + '-one-line'
  return originalName + '.png'
}

export function isRealisticCustomizedAssetName(name: string): boolean {
  const baseName = name.replace(/\.[^.]+$/, '')
  return /-realistic$/i.test(baseName)
}

export function createRealisticCustomizedAssetName(name: string): string {
  const baseName = name.replace(/\.[^.]+$/, '') || 'studio-element'
  const originalName = /-realistic$/i.test(baseName) ? baseName : baseName + '-realistic'
  return originalName + '.png'
}
