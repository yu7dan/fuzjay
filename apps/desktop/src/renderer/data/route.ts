/** Where the main window is. Routes are plain strings so the main process can send them too. */
export type Route =
  | { readonly name: 'home' }
  | { readonly name: 'activity' }
  | { readonly name: 'project'; readonly id: string; readonly tab: ProjectTab }
  | { readonly name: 'settings'; readonly section: SettingsSection }

export type ProjectTab = 'sessions' | 'environment'
export type SettingsSection = 'general' | 'devices' | 'agents' | 'about'

const TABS: readonly ProjectTab[] = ['sessions', 'environment']
const SECTIONS: readonly SettingsSection[] = ['general', 'devices', 'agents', 'about']

export function parseRoute(text: string): Route {
  const [name = '', a = '', b = ''] = text.replace(/^#/, '').split('/')
  if (name === 'activity') return { name: 'activity' }
  if (name === 'project' && a !== '') return { name: 'project', id: decodeURIComponent(a), tab: TABS.find((t) => t === b) ?? 'sessions' }
  if (name === 'settings') return { name: 'settings', section: SECTIONS.find((s) => s === a) ?? 'general' }
  return { name: 'home' }
}

export function routeText(route: Route): string {
  switch (route.name) {
    case 'home':
    case 'activity':
      return route.name
    case 'project':
      return `project/${encodeURIComponent(route.id)}/${route.tab}`
    case 'settings':
      return `settings/${route.section}`
  }
}
