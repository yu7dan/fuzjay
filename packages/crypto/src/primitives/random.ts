import { lib } from '../sodium/index.js'

export const randomBytes = (length: number): Uint8Array => lib().randombytes_buf(length)
