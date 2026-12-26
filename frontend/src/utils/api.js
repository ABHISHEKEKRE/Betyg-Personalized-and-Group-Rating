// src/utils/axios.js
import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL// Base URL for your backend API
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token'); // Retrieve token from localStorage
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`; // Add Authorization header if token exists
    }
    return config;
  },
  (error) => Promise.reject(error)
);

export default api;