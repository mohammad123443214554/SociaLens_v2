import { createClient } from '@/lib/supabase/server'
import type { StudioProjectType } from './project-id'

type StudioDraftSummary = {
  id: string
  name: string
  template_id: string | null
}

/**
 * Resolve a missing editor URL to a draft only when there is exactly one
 * project of that type. When several drafts exist, the caller should send
 * the user back to the Studio workspace so they can choose safely.
 */
export async function getSingleStudioDraft(
  projectType: StudioProjectType,
): Promise<StudioDraftSummary | null> {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) return null

  const { data, error } = await supabase
    .from('studio_projects')
    .select('id,name,template_id')
    .eq('user_id', user.id)
    .eq('project_type', projectType)
    .order('updated_at', { ascending: false })
    .limit(2)

  if (error) throw error
  if (!data || data.length !== 1) return null

  return data[0] as StudioDraftSummary
}
