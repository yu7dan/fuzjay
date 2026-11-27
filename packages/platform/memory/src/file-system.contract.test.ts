import { describeFileSystemContract } from '@fuzjay/adapter-kit'
import { createMemoryFileSystem } from './file-system.js'

describeFileSystemContract('memory', () =>
  Promise.resolve({
    fs: createMemoryFileSystem(),
    root: '/root',
    join: (...parts: string[]): string => parts.join('/'),
  }),
)
