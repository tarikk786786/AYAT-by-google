// Explicit local-development entry point. Cloud deployments must never mount Vite
// middleware or expose /@vite/client, even if the platform invokes the dev script.
const isCloud =
  Boolean(process.env.K_SERVICE) ||
  Boolean(process.env.APP_URL?.includes('run.app')) ||
  Boolean(process.env.K_REVISION);

if (isCloud || process.env.NODE_ENV === 'production') {
  process.env.AYAT_DEV_SERVER = 'false';
  process.env.NODE_ENV = 'production';
} else {
  process.env.AYAT_DEV_SERVER = 'true';
  process.env.NODE_ENV ??= 'development';
}

await import('../server.ts');
