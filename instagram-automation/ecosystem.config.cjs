// PM2: `pm2 start ecosystem.config.cjs` sobe o servidor web e o worker.
module.exports = {
  apps: [
    {
      name: "web",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000 -H 127.0.0.1",
      env: { NODE_ENV: "production" },
      max_memory_restart: "800M",
    },
    {
      name: "worker",
      script: "node_modules/tsx/dist/cli.mjs",
      args: "src/worker/index.ts",
      env: { NODE_ENV: "production" },
      kill_timeout: 15000,
      max_memory_restart: "400M",
    },
  ],
};
