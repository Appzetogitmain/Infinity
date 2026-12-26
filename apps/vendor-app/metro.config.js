const path = require('path')
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')

// Code in shared/ is used directly as source. Its npm packages come from this app.
const shared = path.resolve(__dirname, '../../shared')

module.exports = mergeConfig(getDefaultConfig(__dirname), {
  watchFolders: [shared],
  resolver: {
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
    extraNodeModules: Object.fromEntries(
      ['contracts', 'mobile-core', 'mobile-ui', 'tokens'].map((name) => [
        `@shared/${name}`,
        path.join(shared, name),
      ])
    ),
  },
});
