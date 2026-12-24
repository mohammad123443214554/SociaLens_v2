import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { StudioPhotoEditor } from '@/components/studio/StudioPhotoEditor'
import { getSingleStudioDraft } from '@/lib/studio/editor-route'
import { isStudioProjectId } from '@/lib/studio/project-id'

export const metadata: Metadata = {
  title: 'Photo Editor | SociaLens Studio',
  description: 'Create photo designs in the SociaLens Studio canvas workspace.',
  robots: { index: false, follow: false },
}

export default async function StudioPhotoEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ name?: string; template?: string; projectId?: string }>
}) {
  const params = await searchParams
  const requestedProjectId = (params.projectId || '').trim()

  // Match the video editor guard so a malformed link never reaches Supabase.
  if (!isStudioProjectId(requestedProjectId)) {
    const draft = await getSingleStudioDraft('photo')
    if (draft) {
      const query = new URLSearchParams({ projectId: draft.id, name: draft.name })
      if (draft.template_id) query.set('template', draft.template_id)
      redirect('/studio/photo-editor?' + query.toString())
    }
    redirect('/studio')
  }

  const projectName = (params.name || 'Untitled photo project').slice(0, 80)
  const templateId = (params.template || '').slice(0, 64)

  return <StudioPhotoEditor projectName={projectName} templateId={templateId} projectId={requestedProjectId} />
}
