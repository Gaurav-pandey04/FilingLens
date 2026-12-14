import axios from "axios";

const API_BASE = import.meta.env.VITE_API_BASE || "/api";

export const WORKSPACE_STORAGE_KEY = "filinglens_workspace_id";

let _tokenProvider = null;

export function setAccessTokenProvider(fn) {
  _tokenProvider = typeof fn === "function" ? fn : null;
}

const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 120000,
});

apiClient.interceptors.request.use(async (config) => {
  config.headers = config.headers || {};
  try {
    const wsId = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (wsId) {
      config.headers["X-Workspace-Id"] = wsId;
    }
  } catch {
    // ignore storage access errors in restricted environments
  }
  if (_tokenProvider) {
    try {
      const token = await _tokenProvider();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // ignore token retrieval failures; backend will return 401 if required
    }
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
