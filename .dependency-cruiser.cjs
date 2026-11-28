// Fuzjay · dependency layering rules
// Single source of truth: the LAYERS table below.

/** The @fuzjay packages each package (or group of packages) may depend on. References within its own directory are always allowed. */
const LAYERS = [
  { name: 'std', path: 'packages/std', may: [] },
  { name: 'protocol', path: 'packages/protocol', may: ['std'] },
  { name: 'crypto', path: 'packages/crypto', may: ['std', 'protocol'] },
  { name: 'contracts', path: 'packages/contracts', may: ['std', 'protocol'] },
  { name: 'core', path: 'packages/core', may: ['std', 'protocol', 'crypto', 'contracts'] },
  { name: 'adapter-kit', path: 'packages/adapter-kit', may: ['std', 'protocol', 'contracts'] },
  { name: 'engine', path: 'packages/engine', may: ['std', 'protocol', 'crypto', 'contracts', 'core', 'adapter-kit'] },
  { name: 'api', path: 'packages/api', may: ['std', 'protocol'] },
  ...['agents', 'storage', 'transport', 'platform'].map((kind) => ({
    name: kind,
    path: `packages/${kind}/[^/]+`,
    may: ['std', 'protocol', 'contracts', 'adapter-kit'],
  })),
  ...['cli', 'mcp', 'hook-shim', 'desktop'].map((app) => ({
    name: `app:${app}`,
    path: `apps/${app}`,
    may: ['std', 'api'],
  })),
]

const PACKAGE_DIRS = {
  std: 'packages/std',
  protocol: 'packages/protocol',
  crypto: 'packages/crypto',
  contracts: 'packages/contracts',
  core: 'packages/core',
  'adapter-kit': 'packages/adapter-kit',
  engine: 'packages/engine',
  api: 'packages/api',
}

/** Compile one layer entry into a rule forbidding dependencies on other packages / apps. */
function layerRule({ name, path, may }) {
  const allowed = may.map((p) => PACKAGE_DIRS[p])
  const self = `^${path}/`
  return {
    name: `layer:${name}`,
    comment: `${name} may only depend on: ${may.join(', ') || '(none)'}`,
    severity: 'error',
    from: { path: `^${path}/` },
    to: {
      path: '^(packages|apps)/',
      pathNot: [self, ...allowed.map((dir) => `^${dir}/`)],
    },
  }
}

const IO_MODULES = '^(node:)?(fs|fs/promises|net|dgram|http|https|http2|tls|dns|child_process|os|worker_threads|cluster)$'

module.exports = {
  forbidden: [
    ...LAYERS.map(layerRule),
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'pure-core-and-engine',
      comment: 'core and engine must stay pure: all external reads and writes go through contracts ports',
      severity: 'error',
      from: { path: '^packages/(core|engine)/' },
      to: { dependencyTypes: ['core'], path: IO_MODULES },
    },
    {
      name: 'crypto-only-in-crypto',
      comment: 'Only @fuzjay/crypto may use cryptography libraries',
      severity: 'error',
      from: { pathNot: '^packages/crypto/' },
      to: { path: '(^(node:)?crypto$)|node_modules/(libsodium|sodium-native|@noble|tweetnacl)' },
    },
    {
      name: 'packages-never-import-apps',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'apps-never-import-each-other',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'no-unresolvable',
      comment: 'Usually means a deep import of an internal file from some package; import only through the package entry point',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(node_modules|dist|coverage)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['@fuzjay/source', 'import', 'types', 'default'],
      // The desktop renderer imports its own modules without an extension (Vite / bundler style).
      extensions: ['.ts', '.tsx', '.js'],
    },
  },
}
