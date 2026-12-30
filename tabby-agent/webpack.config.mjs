import * as url from 'node:url'
const __dirname = url.fileURLToPath(new URL('.', import.meta.url))

import config from '../webpack.plugin.config.mjs'

export default () => config({
    name: 'agent',
    dirname: __dirname,
    // Marked 4 exposes an ESM entry in `module` and a UMD entry in `browser`.
    // Bundling the UMD entry inside Tabby's UMD plugin leaves its namespace empty.
    mainFields: ['esm2015', 'module', 'browser', 'main'],
})
