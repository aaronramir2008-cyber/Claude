// app.json holds the settings. This only adds the sub-folder that GitHub Pages
// serves the web version from (EXPO_BASE_URL=/claude).
module.exports = ({ config }) => ({
  ...config,
  experiments: { ...config.experiments, baseUrl: process.env.EXPO_BASE_URL ?? '' },
});
