import { build } from 'esbuild'
import { writeFile, readFile, mkdir } from 'node:fs/promises'
for (const dir of ['build', 'lib']) await mkdir(dir, { recursive: true })
const settings = {
  bundle: true,
  platform: 'browser',
  minify: true,
  legalComments: 'inline',
  charset: 'utf8',
  target: 'es2022',
  loader: { '.css': 'text', '.svg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
}
await build({
  ...settings,
  entryPoints: ['src/client.jsx'],
  format: 'cjs',
  external: ['react'],
  outfile: 'lib/client.js',
  banner: {
    js: 'window.__ModuleLoader__.load({id:"dsh-prismlens",factory:require=>{var module={exports:{}};var exports=module.exports;',
  },
  footer: { js: 'return module.exports},meta:()=>({})});' },
})
const standalone = await build({
  ...settings,
  entryPoints: ['src/preview.jsx'],
  format: 'iife',
  write: false,
})
let notices = ''
for (const pkg of ['fflate', 'react', 'react-dom', 'scheduler'])
  notices += '# ' + pkg + '\n\n' + (await readFile('node_modules/' + pkg + '/LICENSE', 'utf8')) + '\n\n'
await writeFile('THIRD_PARTY.md', notices)
const safe = (x) => x.replaceAll(/<\/script/gi, '<\\/script')
await writeFile(
  'build/PrismLens.html',
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>统计绘图助手 · PrismLens</title><style>html,body,#app{margin:0;height:100%}</style><div id="app"></div><script>' +
    safe(standalone.outputFiles[0].text) +
    '</script><script type="text/plain">' +
    safe(notices) +
    '</script></html>',
)
