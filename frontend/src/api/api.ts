import axios from "axios";

const baseURL = import.meta.env.VITE_API_BASE_URL;

if (!baseURL) {
  console.error(
    "[api] VITE_API_BASE_URL is not set. Copy frontend/.env.example to frontend/.env and restart the dev server.",
  );
}

const api = axios.create({
  baseURL,
  withCredentials: true,
});

export default api;
