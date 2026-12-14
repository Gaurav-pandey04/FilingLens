import axios from "axios";

const API_BASE = import.meta.env.VITE_API_BASE || "/api";

export const WORKSPACE_STORAGE_KEY = "filinglens_workspace_id";

const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 120000,
});

apiClient.interceptors.request.use((config) => {
  try {
    const wsId = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (wsId) {
      config.headers = config.headers || {};
      config.headers["X-Workspace-Id"] = wsId;
    }
  } catch {
    // ignore storage access errors in restricted environments
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const message =
      error?.response?.data?.detail ||
      error?.response?.data?.message ||
      error?.message ||
      "Request failed";
    return Promise.reject(new Error(message));
  }
);

export default apiClient;
