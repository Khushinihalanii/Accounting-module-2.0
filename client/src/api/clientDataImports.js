import { apiRequest } from './client.js';

export const clientDataImportsApi = {
  preview: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/client-data-imports/preview`, {
      method: 'POST',
      body: data, // { importType, rows, options }
    });
  },

  execute: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/client-data-imports/execute`, {
      method: 'POST',
      body: data, // { importType, validatedRows, options }
    });
  },
};

export default clientDataImportsApi;
