import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { StudioVideoEditor } from '@/components/studio/StudioVideoEditor'
import { getSingleStudioDraft } from '@/lib/studio/editor-route'
import { isStudioProjectId } from '@/lib/studio/project-id'

export const metadata: Metadata = {
  title: 'Video Editor | SociaLens Studio',
  description: 'Arrange and trim video and photo clips, preview media, and add a music track in SociaLens Studio.',
  robots: { index: false, follow: false },
}

export default async function StudioVideoEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ name?: string; template?: string; projectId?: string }>
}) {
  const params = await searchParams
  const requestedProjectId = (params.projectId || '').trim()

  // Never mount the editor with an empty ID: PostgREST treats .eq('id', '')
  // as an invalid UUID and the editor reports "Could not load draft".
  if (!isStudioProjectId(requestedProjectId)) {
    const draft = await getSingleStudioDraft('video')
    if (draft) {
      const query = new URLSearchParams({ projectId: draft.id, name: draft.name })
      if (draft.template_id) query.set('template', draft.template_id)
      redirect('/studio/video-editor?' + query.toString())
    }
    redirect('/studio')
  }

  const projectName = (params.name || 'Untitled video project').slice(0, 80)
  const templateId = (params.template || '').slice(0, 64)

  return <StudioVideoEditor projectName={projectName} templateId={templateId} projectId={requestedProjectId} />
}
