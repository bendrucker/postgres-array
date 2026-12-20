/**
 * A parsed Postgres array. `NULL` elements are `null`, and multidimensional
 * arrays are nested: `{{1,2},{3,NULL}}` parses to `[['1', '2'], ['3', null]]`.
 */
export type PostgresArray<T> = Array<T | null | PostgresArray<T>>;

export function parse(source: string): PostgresArray<string>;
export function parse<T>(source: string, transform: (value: string) => T): PostgresArray<T>;
