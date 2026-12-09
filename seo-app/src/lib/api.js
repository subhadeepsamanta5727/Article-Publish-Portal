import axios from "axios";

const apiBaseUrl = import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? "/api" : "http://localhost:5000/api");

const ACCESS_TOKEN_KEY = "seo_access_token";
const CSRF_TOKEN_KEY = "seo_csrf_token";
export const AUTH_EXPIRED_EVENT = "seo:auth-expired";

const api = axios.create({
  baseURL: apiBaseUrl,
  headers: { "Content-Type": "application/json" },
  withCredentials: true,
});

const getCookie = (name) =>
  document.cookie
    .split("; ")
    .find((item) => item.startsWith(`${name}=`))
    ?.split("=")
    .slice(1)
    .join("=");

export const getCsrfToken = () =>
  getCookie(CSRF_TOKEN_KEY) || localStorage.getItem(CSRF_TOKEN_KEY) || "";

export const setCsrfToken = (token) => {
  if (token) localStorage.setItem(CSRF_TOKEN_KEY, token);
};

export const clearAuthTokens = () => {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(CSRF_TOKEN_KEY);
};

const isAuthCredentialRoute = (url = "") =>
  url.includes("/auth/login") ||
  url.includes("/auth/register") ||
  url.includes("/auth/refresh-token");

// Share one in-flight refresh call so concurrent 401s do not race token rotation.
let refreshPromise = null;

const refreshSession = async () => {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const csrfToken = getCsrfToken();
      if (!csrfToken) {
        throw new Error("Missing CSRF token for refresh");
      }

      const result = await axios.post(
        `${api.defaults.baseURL}/auth/refresh-token`,
        {},
        {
          withCredentials: true,
          headers: { "X-CSRF-Token": csrfToken },
        },
      );

      const nextAccessToken = result.data?.data?.accessToken;
      const nextCsrfToken = result.data?.data?.csrfToken;
      if (!nextAccessToken) {
        throw new Error("No access token returned by refresh");
      }

      localStorage.setItem(ACCESS_TOKEN_KEY, nextAccessToken);
      if (nextCsrfToken) {
        setCsrfToken(nextCsrfToken);
      }
      return nextAccessToken;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
};

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const csrfToken = getCsrfToken();
  if (csrfToken) config.headers["X-CSRF-Token"] = csrfToken;
  return config;
});

api.interceptors.response.use(
  (response) => {
    // For blob responses (file downloads), return the blob directly
    if (response.data instanceof Blob) {
      return response.data;
    }
    return response.data;
  },
  async (error) => {
    const original = error.config;
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !isAuthCredentialRoute(original.url)
    ) {
      original._retry = true;
      try {
        const nextToken = await refreshSession();
        original.headers.Authorization = `Bearer ${nextToken}`;
        return api(original);
      } catch {
        clearAuthTokens();
        window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
      }
    }
    return Promise.reject(error);
  },
);

export const errorMessage = (error) =>
  error.response?.data?.message || error.message || "Something went wrong.";

export default api;
