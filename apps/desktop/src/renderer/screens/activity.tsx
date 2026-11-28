import type { MountedProjectInfo } from '@fuzjay/api/methods'
import { useApi } from '../data/use-api'
import { useShared } from '../shell/context'
import { PageHead } from '../ui/controls'

function ProjectActivity({ project }: { project: MountedProjectInfo }): React.JSX.Element {
  const activity = useApi('awareness.activity', { cwd: project.root, limit: 4000 }, 10_000)
  return (
    <>
      <div className="sect">{project.name}</div>
      <pre className="pad selectable" style={{ margin: 0, paddingTop: 4, font: '12px/19px var(--mono)', whiteSpace: 'pre-wrap', color: 'var(--fg2)' }}>
        {activity.data?.text ?? 'Nothing has happened on other devices yet.'}
      </pre>
    </>
  )
}

/** Everything agents did on every device, per project. A structured, filterable feed comes with live sync. */
export function ActivityScreen(): React.JSX.Element {
  const { mounted } = useShared()
  return (
    <>
      <PageHead title="Activity" sub="What your agents did on every device" />
      <div className="scroll">
        {mounted.length === 0 && <div className="empty"><p>Add a project to see activity here.</p></div>}
        {mounted.map((p) => <ProjectActivity key={p.id} project={p} />)}
      </div>
    </>
  )
}
