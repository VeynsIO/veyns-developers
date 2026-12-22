import { createApp, configuration, discoverKeys } from './server.mjs'

const config = configuration(Bun.env)
const keys = await discoverKeys(config.issuerBase)
createApp(config, keys)
console.log('Open ' + config.origin + ' through your HTTPS proxy.')
