// Explicit local-development entry point. Production deployments run server.ts directly
// and serve the prebuilt dist/ assets without mounting Vite or its HMR WebSocket client.
process.env.AYAT_DEV_SERVER = 'true';
process.env.NODE_ENV ??= 'development';
await import('../server.ts');
