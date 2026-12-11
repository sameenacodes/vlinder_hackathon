import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('paisaproof_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const activeBusinessId = localStorage.getItem('paisaproof_business_id');
  if (activeBusinessId) {
    config.headers['x-business-id'] = activeBusinessId;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !window.location.pathname.startsWith('/login')) {
      localStorage.removeItem('paisaproof_token');
    }
    return Promise.reject(error);
  }
);

export default api;
