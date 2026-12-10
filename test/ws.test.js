const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const { once } = require('node:events')

const discordRequire = createRequire(require.resolve('discord.js'))
const puppeteerRequire = createRequire(require.resolve('puppeteer'))
const consumers = [
  ['@discordjs/ws', createRequire(discordRequire.resolve('@discordjs/ws'))],
  ['puppeteer-core', createRequire(puppeteerRequire.resolve('puppeteer-core'))]
]

for (const [name, resolveFrom] of consumers) {
  test(`${name}: conexión WebSocket local`, async t => {
    const { WebSocket, WebSocketServer } = resolveFrom('ws')
    const { version } = resolveFrom('ws/package.json')
    t.diagnostic(`ws ${version}`)
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
    let client
    try {
      await once(server, 'listening', { signal: AbortSignal.timeout(5000) })
      server.on('connection', socket => {
        socket.on('message', data => socket.send(data))
      })
      client = new WebSocket(`ws://127.0.0.1:${server.address().port}`)
      client.on('error', () => {}) // once() propaga el error durante la prueba
      await once(client, 'open', { signal: AbortSignal.timeout(5000) })
      const message = once(client, 'message', { signal: AbortSignal.timeout(5000) })
      client.send('TS-League')
      const [data] = await message
      assert.equal(data.toString(), 'TS-League')
    } finally {
      client?.terminate()
      for (const socket of server.clients) socket.terminate()
      await new Promise(resolve => server.close(resolve))
    }
  })
}
