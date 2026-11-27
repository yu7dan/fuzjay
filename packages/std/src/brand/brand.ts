declare const brandTag: unique symbol

/**
 * Branded types: values with the same structure but different meaning
 * (device ID, project ID, ...) cannot be mixed at compile time.
 * Branded values can only be produced by their corresponding parse functions.
 */
export type Brand<T, B extends string> = T & { readonly [brandTag]: B }
