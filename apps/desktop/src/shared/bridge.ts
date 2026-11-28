/**
 * The narrow surface the renderer may use, exposed by the preload script as `window.fuzjay`.
 * The renderer never touches Node, the file system or the daemon socket directly: every request
 * crosses this bridge, and the main process only forwards the API methods listed below.
 */
import type { ApiError, ApiMethod, ApiParams, ApiResult } from '@fuzjay/api/methods'

export type BridgeResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: ApiError }

/** Methods a window may call. `awareness.digest` is missing on purpose: it moves delivery cursors and belongs to agent hooks. */
export const RENDERER_METHODS = [
  'status',
  'account.create',
  'account.join',
  'projects.list',
  'projects.add',
  'projects.mount',
  'project.environment',
  'sync.now',
  'sessions.list',
  'sessions.resume',
  'awareness.activity',
  'awareness.status',
  'awareness.set',
  'agents.access',
  'devices.list',
  'pair.offer',
  'pair.next',
  'pair.decide',
  'pair.prepare',
  'pair.finish',
] as const satisfies readonly ApiMethod[]

export type RendererMethod = (typeof RENDERER_METHODS)[number]

export type ThemeMode = 'system' | 'light' | 'dark'

export interface FuzjayBridge {
  readonly platform: 'darwin' | 'win32' | 'linux'
  call<M extends RendererMethod>(method: M, params: ApiParams<M>): Promise<BridgeResult<ApiResult<M>>>
  /** Resume a session in the user's terminal, in this device's paths. */
  resume(projectId: string, key: string): Promise<BridgeResult<null>>
  /** Native folder picker; `null` when cancelled. */
  pickFolder(): Promise<string | null>
  /** Show the main window, optionally at a route such as `project/<id>`. */
  openMain(route?: string): void
  /** Popover only: fit the window to its content height. */
  fitHeight(height: number): void
  /** Keep native chrome (vibrancy, title bar) in step with the chosen theme. */
  setTheme(mode: ThemeMode): void
  /** Called when the main process asks the window to show a route. Returns an unsubscribe function. */
  onRoute(listener: (route: string) => void): () => void
  quit(): void
}

/** IPC channel names, shared by main and preload. */
export const CHANNEL = {
  call: 'fj:call',
  resume: 'fj:resume',
  pickFolder: 'fj:pick-folder',
  openMain: 'fj:open-main',
  setTheme: 'fj:set-theme',
  fitHeight: 'fj:fit-height',
  route: 'fj:route',
  quit: 'fj:quit',
} as const
