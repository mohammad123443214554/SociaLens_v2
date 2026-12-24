export type StudioProjectType = 'photo' | 'video'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isStudioProjectId(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim())
}
