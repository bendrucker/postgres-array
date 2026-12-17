import test from 'tape'
import * as hegel from '@hegeldev/hegel'
import * as gs from '@hegeldev/hegel/generators'
import { parse } from './index.js'

// Renders an array the way Postgres's array_out does with default settings:
// an element is double-quoted if it is empty, contains braces, the delimiter,
// a double quote, a backslash or ASCII white space, or equals NULL in any
// case. Inside quotes, double quotes and backslashes are backslash-escaped.
// A `[lower:upper]` prefix per dimension is emitted only when some lower
// bound is not 1.
function renderElement (value) {
  if (value === null) return 'NULL'
  if (value === '' || /[{}",\\ \t\n\r\v\f]/.test(value) || /^null$/i.test(value)) {
    return '"' + value.replace(/[\\"]/g, '\\$&') + '"'
  }
  return value
}

function renderNested (value) {
  return Array.isArray(value)
    ? '{' + value.map(renderNested).join(',') + '}'
    : renderElement(value)
}

function render (value, lowerBounds = []) {
  if (value.length === 0) return '{}'
  let prefix = ''
  if (lowerBounds.some(bound => bound !== 1)) {
    let level = value
    for (const lower of lowerBounds) {
      prefix += `[${lower}:${lower + level.length - 1}]`
      level = level[0]
    }
    prefix += '='
  }
  return prefix + renderNested(value)
}

// float8out with the default extra_float_digits: shortest round-trip digits,
// plain notation for exponents in [-4, 15), otherwise e+XX / e-XX.
function renderFloat8 (number) {
  if (Object.is(number, -0)) return '-0'
  if (!Number.isFinite(number)) return String(number)
  const [mantissa, exponent] = number.toExponential().split('e')
  const power = Number(exponent)
  if (power >= -4 && power < 15) return String(number)
  return mantissa + 'e' + (power < 0 ? '-' : '+') + String(Math.abs(power)).padStart(2, '0')
}

// Postgres text cannot hold NUL or unpaired surrogates.
const anyText = gs.text({ excludeCategories: ['Cs'], excludeCharacters: '\u0000' })
const trickyText = gs.text({ alphabet: '{}",\\ \t\n\r\u000b\fNULnul\u00a0x' })
const textElement = gs.oneOf(
  gs.just(null),
  anyText,
  trickyText,
  gs.sampledFrom(['NULL', 'null', '', '"', '\\', '{}', '1,2'])
)

// Postgres arrays are rectangular: every sub-array at a level has the same
// length. Empty arrays have no dimensions and always print as `{}`.
function drawArray (tc, element) {
  const dimensions = tc.draw(gs.integers({ minValue: 0, maxValue: 4 }), 'dimensions')
  if (dimensions === 0) return { value: [], lowerBounds: [] }
  const sizes = tc.draw(gs.arrays(gs.integers({ minValue: 1, maxValue: 3 }), { minSize: dimensions, maxSize: dimensions }), 'sizes')
  const lowerBounds = tc.draw(gs.arrays(gs.oneOf(gs.just(1), gs.integers({ minValue: -10, maxValue: 10 })), { minSize: dimensions, maxSize: dimensions }), 'lowerBounds')
  const build = (depth) => Array.from({ length: sizes[depth] }, () =>
    depth === dimensions - 1 ? tc.draw(element) : build(depth + 1)
  )
  return { value: build(0), lowerBounds }
}

test('parse inverts Postgres text[] output', function (t) {
  hegel.test((tc) => {
    const { value, lowerBounds } = drawArray(tc, textElement)
    const source = render(value, lowerBounds)
    const parsed = parse(source)
    if (JSON.stringify(parsed) !== JSON.stringify(value)) {
      throw new Error(`parse(${JSON.stringify(source)}) = ${JSON.stringify(parsed)}, expected ${JSON.stringify(value)}`)
    }
  })
  t.pass('property held')
  t.end()
})

test('transform is applied to every non-null element in order', function (t) {
  hegel.test((tc) => {
    const { value, lowerBounds } = drawArray(tc, textElement)
    const source = render(value, lowerBounds)
    const seen = []
    const parsed = parse(source, (element) => {
      seen.push(element)
      return { element }
    })
    const flat = (array) => array.flatMap(item => Array.isArray(item) ? flat(item) : [item])
    const wrap = (array) => array.map(item => Array.isArray(item) ? wrap(item) : item === null ? null : { element: item })
    if (JSON.stringify(seen) !== JSON.stringify(flat(value).filter(item => item !== null))) {
      throw new Error(`transform saw ${JSON.stringify(seen)} for ${JSON.stringify(source)}`)
    }
    if (JSON.stringify(parsed) !== JSON.stringify(wrap(value))) {
      throw new Error(`parse(${JSON.stringify(source)}, transform) = ${JSON.stringify(parsed)}`)
    }
  })
  t.pass('property held')
  t.end()
})

test('float8[] output round trips through parseFloat', function (t) {
  const element = gs.oneOf(gs.just(null), gs.floats({ allowNan: true, allowInfinity: true }))
  hegel.test((tc) => {
    const { value, lowerBounds } = drawArray(tc, element)
    const asText = (array) => array.map(item => Array.isArray(item) ? asText(item) : item === null ? null : renderFloat8(item))
    const source = render(asText(value), lowerBounds)
    const parsed = parse(source, parseFloat)
    const same = (a, b) => Array.isArray(a)
      ? Array.isArray(b) && a.length === b.length && a.every((item, index) => same(item, b[index]))
      : Object.is(a, b)
    if (!same(parsed, value)) {
      throw new Error(`parse(${JSON.stringify(source)}, parseFloat) = ${JSON.stringify(parsed)}`)
    }
  })
  t.pass('property held')
  t.end()
})
