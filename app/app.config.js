module.exports = ({ config }) => {
  if (process.env.ALIANZA_ANDROID_LAB !== '1') return config;
  return {
    ...config,
    name: 'Alianza Servicios Laboratorio',
    plugins: [...(config.plugins ?? []), ['expo-build-properties', { android: { usesCleartextTraffic: true } }]],
  };
};
