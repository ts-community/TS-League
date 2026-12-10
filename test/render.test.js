const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const filename = path.resolve(__dirname, '../src/render/render.js')
const source = fs.readFileSync(filename, 'utf8')

function setup(failure) {
  const calls = []
  const png = Buffer.from('mock PNG')
  const error = new Error(failure)
  const step = (name, value) => async () => {
    calls.push(name)
    if (failure === name) throw error
    return value
  }
  const page = {
    setContent: async (html, options) => {
      calls.push('setContent')
      assert.equal(html, '<div id="capture">TS</div>')
      assert.equal(options.waitUntil, 'networkidle0')
      if (failure === 'setContent') throw error
    },
    $: async selector => {
      calls.push('selector')
      assert.equal(selector, '#capture')
      return failure === 'missing' ? null : { screenshot: step('screenshot', png) }
    }
  }
  const browser = { newPage: step('newPage', page), close: step('close') }
  const modules = {
    puppeteer: { launch: step('launch', browser) },
    './upload.js': { uploadToImgBB: async buffer => {
      calls.push('upload')
      assert.equal(buffer, png)
      return 'https://example.test/image.png'
    } },
    fs: { promises: { readFile: step('readFile', '<div id="capture">{{name}}</div>') } },
    path
  }
  const module = { exports: {} }
  vm.runInNewContext(source, {
    module,
    __dirname: path.dirname(filename),
    require: name => {
      assert.ok(Object.hasOwn(modules, name), `Unexpected module: ${name}`)
      return modules[name]
    }
  }, { filename })
  return { ...module.exports, calls, png, error }
}

test('renderTemplate devuelve la imagen y cierra Chromium', async () => {
  const { renderTemplate, calls, png } = setup()
  assert.equal(await renderTemplate('test', { name: 'TS' }), png)
  assert.deepEqual(calls, ['readFile', 'launch', 'newPage', 'setContent', 'selector', 'screenshot', 'close'])
})

for (const failure of ['newPage', 'setContent', 'screenshot']) {
  test(`cierra Chromium si falla ${failure}`, async () => {
    const { renderTemplate, calls, error } = setup(failure)
    await assert.rejects(renderTemplate('test', { name: 'TS' }), err => err === error)
    assert.equal(calls.at(-1), 'close')
    assert.equal(calls.filter(call => call === 'close').length, 1)
  })
}

test('cierra Chromium si falta #capture', async () => {
  const { renderTemplate, calls } = setup('missing')
  await assert.rejects(renderTemplate('test', { name: 'TS' }), /No se encontró el elemento/)
  assert.equal(calls.at(-1), 'close')
})

test('no intenta cerrar un navegador que no se inició', async () => {
  const { renderTemplate, calls, error } = setup('launch')
  await assert.rejects(renderTemplate('test', { name: 'TS' }), err => err === error)
  assert.deepEqual(calls, ['readFile', 'launch'])
})

test('generateImage cierra Chromium antes de subir la imagen', async () => {
  const { generateImage, calls } = setup()
  assert.equal(await generateImage('test', { name: 'TS' }), 'https://example.test/image.png')
  assert.deepEqual(calls.slice(-2), ['close', 'upload'])
})
