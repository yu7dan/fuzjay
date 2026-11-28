import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { bridge } from '../data/bridge'
import { parseRoute, routeText, type Route } from '../data/route'
import { ActivityScreen } from '../screens/activity'
import { HomeScreen } from '../screens/home'
import { ProjectScreen } from '../screens/project'
import { SettingsScreen } from '../screens/settings'
import { WelcomeScreen } from '../screens/welcome'
import { Button } from '../ui/controls'
import { Ico } from '../ui/icons'
import { Split } from '../ui/split'
import { Tally } from '../ui/tally'
import { ToastHost } from '../ui/toast'
import { SharedProvider, useShared } from './context'
import { SettingsSidebar, Sidebar } from './sidebar'

function Screen({ route }: { route: Route }): React.JSX.Element {
  switch (route.name) {
    case 'home':
      return <HomeScreen />
    case 'activity':
      return <ActivityScreen />
    case 'project':
      return <ProjectScreen id={route.id} tab={route.tab} />
    case 'settings':
      return <SettingsScreen section={route.section} />
  }
}

function Offline(): React.JSX.Element {
  const { refresh } = useShared()
  return (
    <div className="offline drag">
      <div>
        <Tally state="off" size={28} />
        <h2>Starting Fuzjay…</h2>
        <p style={{ fontSize: 12.5, margin: '0 0 14px' }}>The background service isn't answering yet.</p>
        <Button onClick={refresh}><Ico icon={RefreshCw} small />Try again</Button>
      </div>
    </div>
  )
}

function Body({ route }: { route: Route }): React.JSX.Element {
  const { connected, status } = useShared()
  if (!connected) return <Offline />
  if (status?.device === null) return <WelcomeScreen />
  return (
    <div className="win">
      <Split id="sidebar" side="left" initial={204} min={180} max={320} className="wgrid">
        {route.name === 'settings' ? <SettingsSidebar section={route.section} /> : <Sidebar route={route} />}
        <section className="main">
          <Screen route={route} />
        </section>
      </Split>
    </div>
  )
}

/** The main window: sidebar + one screen. Routes survive reloads through the URL hash. */
export function MainWindow(): React.JSX.Element {
  const [route, setRoute] = useState<Route>(() => parseRoute(sessionStorage.getItem('route') ?? 'home'))
  const go = (next: Route): void => {
    sessionStorage.setItem('route', routeText(next))
    setRoute(next)
  }
  useEffect(() => bridge.onRoute((text) => { go(parseRoute(text)) }), [])
  return (
    <SharedProvider go={go}>
      <Body route={route} />
      <ToastHost />
    </SharedProvider>
  )
}
