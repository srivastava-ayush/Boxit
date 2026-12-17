import axios from "axios";

const configuredBaseURL = import.meta.env.VITE_API_BASE_URL;
const baseURL = configuredBaseURL || (import.meta.env.DEV ? "http://localhost:5000" : undefined);

if (!configuredBaseURL) {
  console.warn(
    import.meta.env.DEV
      ? "[api] VITE_API_BASE_URL is not set; falling back to http://localhost:5000. Copy frontend/.env.example to frontend/.env."
      : "[api] VITE_API_BASE_URL is not set. Requests will use the current origin.",
  );
}

const api = axios.create({
  baseURL,
  withCredentials: true,
});

export default api;
