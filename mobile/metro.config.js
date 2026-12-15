// Configuração do Metro: permite importar o domínio compartilhado com a web (../src/domain)
// sem duplicar código e sem transformar o repositório em monorepo.
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const projectRoot = __dirname
const sharedRoot = path.resolve(projectRoot, '../src')

const config = getDefaultConfig(projectRoot)

config.watchFolders = [...(config.watchFolders ?? []), sharedRoot]

const upstreamResolve = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstreamResolve ?? context.resolveRequest
  // Pacotes importados pelo código compartilhado (zod, polygon-clipping) são resolvidos
  // a partir de mobile/node_modules, nunca de uma instalação da aplicação web.
  const isBare = !moduleName.startsWith('.') && !path.isAbsolute(moduleName)
  if (isBare && context.originModulePath.startsWith(sharedRoot + path.sep)) {
    return resolve({ ...context, originModulePath: path.join(projectRoot, 'index.ts') }, moduleName, platform)
  }
  return resolve(context, moduleName, platform)
}

module.exports = config
