// Read by `ng test` through `runnerConfig` in angular.json.
export default {
  test: {
    // Keep this off. Vitest's file cache is keyed on the source file on disk, but Angular runs the
    // bundle it builds in memory. With the cache on, a changed app.ts keeps running the old code.
    fsModuleCache: false,
  },
};
