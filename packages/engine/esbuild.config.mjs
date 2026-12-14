import * as esbuild from 'esbuild'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outdir = path.resolve(__dirname, '../../dist/packages/engine')
const outfile = path.resolve(outdir, 'main.js')

// Skip rebuild if the dist already exists — avoids hanging when esbuild binary
// is broken or stuck. Use --force to rebuild anyway.
if (!process.argv.includes('--force') && fs.existsSync(outfile)) {
    const stat = fs.statSync(outfile)
    if (stat.size > 0) {
        console.log('[engine] dist/packages/engine/main.js already exists, skipping build. Use --force to rebuild.')
        process.exit(0)
    }
}

fs.mkdirSync(outdir, { recursive: true })

await esbuild.build({
    entryPoints: [path.resolve(__dirname, 'src/main.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    outfile,
    format: 'cjs',
    sourcemap: true,
    alias: {
        '@activepieces/shared': path.resolve(__dirname, '../shared/src'),
        '@activepieces/pieces-framework': path.resolve(__dirname, '../pieces/framework/src'),
        '@activepieces/pieces-common': path.resolve(__dirname, '../pieces/common/src'),
    },
    external: ['isolated-vm', 'utf-8-validate', 'bufferutil'],
})
