import { setupHttpWorker } from './worker_http';

setupHttpWorker(`http://localhost:${import.meta.env.VITE_SIM_PORT}`);
