import { parse, type PostgresArray } from './index.js'

// NULL elements are returned as null
export const withNull: PostgresArray<string> = parse('{a,NULL}')
// @ts-expect-error elements can be null
export const strings: string[] = parse('{a,NULL}')

// multidimensional arrays are returned nested, and transform is applied to the leaves
export const nested: PostgresArray<number> = parse('{{1,2},{3,NULL}}', Number)
// @ts-expect-error elements can be nested arrays or null
export const numbers: number[] = parse('{{1,2},{3,NULL}}', Number)

export const lengths: PostgresArray<number> = parse('{a,bc}', (value: string) => value.length)
