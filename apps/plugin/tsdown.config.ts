import { readFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { transform } from 'lightningcss'
import { defineConfig } from 'tsdown'
import pkg from './package.json' with { type: 'json' }

// 浏览器端 bundle 必须是 DSH 模块加载器可识别的经典脚本：window.__ModuleLoader__.load({ id, factory })，
// 以下模块由 DSH 页面提供，不打包进插件。
const PLATFORM_MODULES = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  'zod',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
]
const isPlatformModule = (id: string) => PLATFORM_MODULES.includes(id.replace(/\/client$/, ''))

// CSS Modules：lightningcss 编译出类名映射，CSS 文本在模块加载时写入 <style>，热替换时覆盖旧内容
const CSS_PREFIX = '\0gam-css:'

function cssModules() {
  return {
    name: 'gam-css-modules',
    enforce: 'pre' as const,
    resolveId(source: string, importer?: string) {
      if (!source.endsWith('.module.css') || !importer) return null
      // 虚拟 id 不以 .css 结尾，避免被 tsdown 的 CSS 处理拦截
      return CSS_PREFIX + resolve(dirname(importer), source) + '.js'
    },
    async load(id: string) {
      if (!id.startsWith(CSS_PREFIX)) return null
      const file = id.slice(CSS_PREFIX.length, -3)
      const { code, exports } = transform({
        filename: file,
        code: await readFile(file),
        minify: true,
        cssModules: { pattern: 'gam_[hash]_[local]' },
      })
      const classes = Object.fromEntries(Object.entries(exports ?? {}).map(([k, v]) => [k, v.name]))
      const tagId = `${pkg.name}/${relative(import.meta.dirname, file)}`
      return {
        code: `
const css = ${JSON.stringify(code.toString())};
if (typeof document !== 'undefined') {
  let tag = document.querySelector('style[data-plugin-css=' + JSON.stringify(${JSON.stringify(tagId)}) + ']');
  if (tag === null) {
    tag = document.createElement('style');
    tag.dataset.plugin = ${JSON.stringify(pkg.name)};
    tag.dataset.pluginCss = ${JSON.stringify(tagId)};
    document.head.appendChild(tag);
  }
  tag.textContent = css;
}
export default ${JSON.stringify(classes)};`,
        moduleSideEffects: 'no-treeshake' as const,
      }
    },
  }
}

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    outDir: 'lib',
    format: 'esm',
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: false,
    clean: false,
  },
  {
    entry: { client: 'src/client/index.ts' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    target: 'es2022',
    fixedExtension: false,
    outExtensions: () => ({ js: '.js' }),
    dts: false,
    clean: false,
    sourcemap: true,
    deps: { neverBundle: isPlatformModule, alwaysBundle: (id: string) => !isPlatformModule(id) },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [cssModules()],
    outputOptions: {
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(pkg.name)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
    },
  },
])
