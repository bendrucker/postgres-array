'use strict'

const test = require('tape')
const array = require('./')

test(function (t) {
  const string = array.parse
  t.deepEqual(string('{}'), [], 'empty')
  t.deepEqual(string('{""}'), [''], 'empty string')
  t.deepEqual(string('{1,2,3}'), ['1', '2', '3'], 'numerics')
  t.deepEqual(string('{a,b,c}'), ['a', 'b', 'c'], 'strings')
  t.deepEqual(
    string('{"\\"\\"\\"","\\\\\\\\\\\\"}'),
    ['"""', '\\\\\\'],
    'escaped'
  )
  t.deepEqual(
    string(
      '{{3021,663,"PATIENT SISTER",2013},{9876,336,"IMPATIENT SISTER",2014}}'
    ),
    [
      ['3021', '663', 'PATIENT SISTER', '2013'],
      ['9876', '336', 'IMPATIENT SISTER', '2014']
    ],
    'mixed'
  )
  t.deepEqual(string('{NULL,NULL}'), [null, null], 'null')

  t.deepEqual(intArray('{1,2,3}'), [1, 2, 3], 'numerics')
  t.deepEqual(intArray('[0:2]={1,2,3}'), [1, 2, 3], 'numerics')

  t.end()
})

test('scans quoted elements in linear time', function (t) {
  class CountingString extends String {
    indexOf (needle, from = 0) {
      const index = super.indexOf(needle, from)
      this.scanned = (this.scanned || 0) + (index === -1 ? this.length : index + 1) - from
      return index
    }
  }

  const elements = Array(2000).fill('"a b"')
  for (const last of ['"a b"', '"a\\"b"']) {
    const source = new CountingString(`{${elements.join(',')},${last}}`)
    t.equal(array.parse(source).length, 2001)
    t.ok(source.scanned <= 4 * source.length, `scans a bounded multiple of the input ending in ${last}`)
  }
  t.deepEqual(array.parse('{"a b","c\\\\d","e f","g\\"h"}'), ['a b', 'c\\d', 'e f', 'g"h'], 'mixed escapes')
  t.end()
})

test('throws on an unterminated quoted element', function (t) {
  for (const input of ['{"a}', '{a,"b}', '{"a\\"}', '{"}', '{{"a}}', '{"a\\"b","c}']) {
    t.throws(() => array.parse(input), /unterminated quoted element/, input)
  }
  t.end()
})

function intArray (string) {
  return array.parse(string, value => parseInt(value, 10))
}
