// PM2: pm2 start deploy/servidor/ecosystem.config.cjs (desde la raíz del repo en el servidor).
// Una sola instancia: la API tiene tareas periódicas (cola, cursos, sincronización) que no deben duplicarse.
const path = require('node:path');

module.exports = {
  apps: [
    {
      name: 'zoho-moodle-bridge',
      cwd: path.join(__dirname, '..', '..', 'apps', 'api'),
      script: 'dist/main.js',
      node_args: '--env-file=.env',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '400M',
      out_file: path.join(__dirname, '..', '..', 'logs', 'api.log'),
      error_file: path.join(__dirname, '..', '..', 'logs', 'api.log'),
      merge_logs: true,
      time: false, // los registros ya llevan la hora (JSON)
    },
  ],
};
