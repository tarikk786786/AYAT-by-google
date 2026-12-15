module.exports = {
  ci: {
    collect: {
      url: [process.env.AYAT_PERF_URL || 'http://127.0.0.1:3299/'],
      numberOfRuns: Number(process.env.AYAT_LHCI_RUNS || 3),
      settings: {
        preset: 'desktop',
        onlyCategories: ['performance'],
        chromeFlags: [
          '--headless=new',
          '--no-sandbox',
          '--disable-gpu',
          '--disable-dev-shm-usage',
        ],
      },
    },
    assert: {
      assertions: {
        'resource-summary:script:size': [
          'error',
          { maxNumericValue: Number(process.env.AYAT_LHCI_MAX_SCRIPT_BYTES || 1300000) },
        ],
        'total-blocking-time': [
          'error',
          { maxNumericValue: Number(process.env.AYAT_LHCI_MAX_TBT_MS || 600) },
        ],
      },
    },
    upload: {
      target: 'filesystem',
      outputDir: '.perf-reports/lighthouse',
    },
  },
};
