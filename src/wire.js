export const key = 'prismLens',
  pkg = 'dsh-prismlens'
const codec = (limit) => ({
  mode: 'strict',
  typeSymbol: pkg + '#string',
  create: () => ({
    parse(s) {
      if (typeof s !== 'string' || s.length > limit) throw Error('请求大小或格式有误。')
      return s
    },
  }),
})
export const descriptors = [
  {
    id: pkg + '#' + key + '/run',
    namespace: key,
    service: key,
    method: 'run',
    invocation: { kind: 'direct' },
    parameters: [{ name: 'payload', wire: 'payload', source: 'json', codec: codec(12500000) }],
    result: codec(1800000),
    cancellation: { parameter: 'signal' },
    sourceLocation: { file: 'src/wire.js', line: 3, column: 1 },
  },
]
export const definition = { package: pkg, descriptors }
