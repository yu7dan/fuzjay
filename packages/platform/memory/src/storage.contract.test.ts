import { describeStorageContract } from '@fuzjay/adapter-kit'
import { createMemoryStorage } from './storage.js'

describeStorageContract('memory', () => Promise.resolve(createMemoryStorage()))
