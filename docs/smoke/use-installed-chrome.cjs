// Optional preload for the UI smoke suites: run them in the installed Google Chrome (headless, throwaway profile) when
// Playwright's own browser download is missing.  Usage:  node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/<suite>.cjs
const { createRequire } = require('module');
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const launch = chromium.launch.bind(chromium);
chromium.launch = (options = {}) => launch({ channel: 'chrome', ...options });
