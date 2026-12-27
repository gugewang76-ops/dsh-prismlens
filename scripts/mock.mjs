// Isolated DSH test fixture. No user credentials or public listeners.
import { createServer } from 'node:http'
import { writeFileSync } from 'node:fs'
const dir = process.env.PL_DIR
if (!dir || process.cwd() !== dir + '/work' || !dir.includes('/workspace/dsh-prismlens/host/'))
  throw Error('isolated only')
const model = 'deepseek-v4-flash'
const app = createServer(async (req, res) => {
  const json = (v) => {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(v))
  }
  if (req.method === 'GET')
    return json({
      object: 'list',
      has_more: false,
      data: [
        {
          id: model,
          object: 'model',
          type: 'model',
          display_name: 'Local demo',
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
    })
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = JSON.parse(Buffer.concat(chunks))
  const messages = JSON.stringify(body.messages || [])
  const ok =
    messages.includes('蓝色测试') &&
    messages.includes('Model') &&
    !messages.includes('matrix') &&
    !messages.includes('values')
  console.log(ok ? 'PASS safe prompt' : 'unexpected request')
  const text = JSON.stringify({
    reply: ok ? '模拟模型建议已返回' : '未通过',
    questions: [],
    warnings: [],
    patch: { title: '蓝色测试' },
  })
  const usage = {
    input_tokens: 80,
    output_tokens: 12,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
  }
  const message = {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: body.model || model,
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage,
  }
  if (!body.stream) return json({ ...message, content: [{ type: 'text', text }], stop_reason: 'end_turn' })
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
  const emit = (type, obj = {}) =>
    res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...obj }) + '\n\n')
  emit('message_start', { message })
  emit('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
  emit('content_block_delta', { index: 0, delta: { type: 'text_delta', text } })
  emit('content_block_stop', { index: 0 })
  emit('message_delta', {
    delta: { stop_reason: 'end_turn', stop_sequence: null },
    usage: { output_tokens: 14 },
  })
  emit('message_stop')
  res.end()
})
app.listen(0, '127.0.0.1', () =>
  writeFileSync(dir + '/local-url', 'http://127.0.0.1:' + app.address().port + '/anthropic'),
)
