// Arguments made from a zod schema, for trimZod.test.js: one value that should pass, and from it many that should
// not, each different in one place (also optional fields left out or added).
const ID = '3f2b8c1e-9a7d-4c2b-8e1f-0a1b2c3d4e5f'
const WRONG = [undefined, null, '', 'x', -1, 0, 1.5, 1e9, true, [], {}]
const MAX_UNION = 24

const checksOf = (def) => (def.checks ?? []).map((c) => c._zod.def)
const formatOf = (def) => def.format ?? checksOf(def).find((c) => c.format)?.format

function text(def) {
  const format = formatOf(def)
  if (format === 'uuid') return ID
  if (format === 'url') return 'https://example.com/a'
  const checks = checksOf(def)
  const min = checks.find((c) => c.check === 'min_length')?.minimum ?? checks.find((c) => c.check === 'length_equals')?.length ?? 1
  const regex = checks.find((c) => c.format === 'regex')?.pattern
  const candidates = ['a'.repeat(Math.max(min, 1)), '#112233', 'a.b', '16', '1.5']
  return (regex && candidates.find((c) => new RegExp(regex).test(c))) || candidates[0]
}

function number(def) {
  const checks = checksOf(def)
  const low = checks.find((c) => c.check === 'greater_than')
  const high = checks.find((c) => c.check === 'less_than')
  let value = low ? low.value + (low.inclusive ? 0 : 1) : 1
  if (high && value > high.value) value = high.inclusive ? high.value : high.value - 1
  return value
}

/** The values for a schema: the first is meant to pass, the others vary it in one place. */
function values(schema, depth) {
  const def = schema._zod.def
  switch (def.type) {
    case 'string': {
      const long = checksOf(def).find((c) => c.check === 'max_length')
      return [text(def), '', ' a ', 'not a uuid or url', ...(long ? ['a'.repeat(long.maximum + 1)] : []), ...WRONG]
    }
    case 'number': return [number(def), number(def) + 0.5, -1e9, ...WRONG]
    case 'boolean': return [true, false, ...WRONG]
    case 'enum': return [...Object.values(def.entries), ...WRONG]
    case 'literal': return [...def.values, ...WRONG]
    case 'any':
    case 'unknown': return [1, ...WRONG]
    case 'optional':
    case 'default':
    case 'prefault': return [...values(def.innerType, depth), undefined]
    case 'nullable': return [...values(def.innerType, depth), null]
    case 'readonly':
    case 'nonoptional':
    case 'catch': return values(def.innerType, depth)
    case 'pipe': return values(def.in._zod.def.type === 'transform' ? def.out : def.in, depth)
    case 'lazy': return depth > 4 ? [null] : values(def.getter(), depth + 1)
    case 'union': return def.options.slice(0, MAX_UNION).flatMap((o) => values(o, depth + 1)).concat(WRONG)
    case 'intersection': return values(def.left, depth)
    case 'array': {
      const items = depth > 6 ? [1] : values(def.element, depth + 1)
      const checks = checksOf(def)
      const min = checks.find((c) => c.check === 'min_length')?.minimum ?? checks.find((c) => c.check === 'length_equals')?.length ?? 1
      const max = checks.find((c) => c.check === 'max_length')?.maximum
      const of = (n, item = items[0]) => Array.from({ length: n }, () => item)
      return [of(Math.max(min, 1)), of(Math.max(min, 2)), [], ...(max ? [of(max + 1)] : []),
        ...items.slice(1).map((item) => [item, ...of(Math.max(min, 1) - 1)]), ...WRONG]
    }
    case 'record': {
      const key = values(def.keyType, depth + 1)[0]
      const inner = values(def.valueType, depth + 1)
      return [{ [key]: inner[0] }, ...inner.slice(1).map((v) => ({ [key]: v })), { 'no such key': inner[0] }, ...WRONG]
    }
    case 'object': {
      const fields = Object.entries(def.shape).map(([name, field]) => [name, values(field, depth + 1), field._zod.optin === 'optional'])
      // without and with the optional fields: some refinements refuse one of the two
      const pick = (all) => Object.fromEntries(fields.filter(([, , optional]) => all || !optional).map(([name, v]) => [name, v[0]]))
      const bases = [pick(false), pick(true)]
      const changed = fields.flatMap(([name, v]) => [...v.slice(1), v[0]].map((value) => ({ ...bases[0], [name]: value })))
      const missing = Object.keys(bases[1]).map((name) => Object.fromEntries(Object.entries(bases[1]).filter(([k]) => k !== name)))
      return [...bases, ...changed, ...missing, { ...bases[0], extra: 1 }, undefined, null, 'x', []]
    }
    default: throw new Error(`no samples for a ${def.type} schema`)
  }
}

export const samplesFor = (schema) => values(schema, 0)
