import 'dotenv/config';
import { createBackendApp } from './app';
import { dbStorage } from './db';

const app = createBackendApp();
const port = Number(process.env.PORT || process.env.BACKEND_PORT || 3001);

app.get('/', (_req, res) => {
  res.json({
    service: 'SEA IFCE API',
    status: 'ok',
    database: dbStorage.mode,
    health: '/api/health',
  });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`SEA IFCE Backend API running on http://localhost:${port} (db: ${dbStorage.mode})`);
});
