import { apiRequest } from './client.js';

export const healthApi = {
  getHealth: () => apiRequest('/health'),
  getDbHealth: () => apiRequest('/health/db'),
};
