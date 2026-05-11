module.exports = {
  apps: [
    {
      name: 'cassa-backend',
      script: 'dist/server.js',
      instances: 2,
      exec_mode: 'cluster',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '512M',
      kill_timeout: 5000
    }
  ]
};
