export type StudioMainSceneClipSource = {
  kind: 'image' | 'video'
  name: string
  url: string
  duration: number
  trimStart: number
  trimEnd: number
  timelineStart: number
  fileSize: number
  storagePath?: string
}

export function createStudioMainSceneElement<T extends StudioMainSceneClipSource>(
  clip: T,
  elementId: string,
) {
  return {
    id: elementId,
    kind: clip.kind,
    name: clip.name,
    url: clip.url,
    duration: clip.duration,
    trimStart: clip.trimStart,
    trimEnd: clip.trimEnd,
    timelineStart: clip.timelineStart,
    playbackRate: clip.kind === 'video' ? 1 : undefined,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    fileSize: clip.fileSize,
    storagePath: clip.storagePath,
  }
}

export function createStudioBlankMainSceneClip<T extends StudioMainSceneClipSource>(
  clip: T,
  blankSceneId: string,
  previewUrl: string,
) {
  return {
    id: blankSceneId,
    kind: 'image' as const,
    name: 'Blank scene',
    url: previewUrl,
    duration: clip.duration,
    trimStart: clip.trimStart,
    trimEnd: clip.trimEnd,
    timelineStart: clip.timelineStart,
    lane: 0,
    fileSize: 0,
    storagePath: undefined,
    isBlankScene: true as const,
  }
}


/** Resolve the default blank-scene fill from next-themes' resolved appearance. */
export function resolveStudioBlankSceneColor(resolvedTheme: string | undefined, customColor?: string): string {
  if (typeof customColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(customColor)) return customColor.toLowerCase()
  return resolvedTheme === 'light' ? '#ffffff' : '#000000'
}
