const appJson = require('./app.json');

/** GitHub Pages project site: https://loganmulliron.github.io/mull-iron-app/ */
module.exports = () => {
  const baseUrl = (process.env.EXPO_PUBLIC_BASE_URL || '').trim();
  return {
    expo: {
      ...appJson.expo,
      experiments: {
        ...appJson.expo.experiments,
        ...(baseUrl ? { baseUrl } : {}),
      },
    },
  };
};
