export function isSketchCustomizedAssetName(name: string): boolean {
  const baseName = name.replace(/\\.[^.]+$/, '')
  return /-sketch$/i.test(baseName)
}

export function createSketchCustomizedAssetName(name: string): string {
  const baseName = name.replace(/\\.[^.]+$/, '') || 'studio-element'
  const originalName = /-sketch$/i.test(baseName) ? baseName : baseName + '-sketch'
  return originalName + '.png'
}
