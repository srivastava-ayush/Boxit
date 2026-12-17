/** Extracts a backend error message from an unknown thrown value. */
export const getApiErrorMessage = (error: unknown, fallback: string): string => {
  const message = (
    error as { response?: { data?: { message?: unknown } } } | null
  )?.response?.data?.message;

  return typeof message === "string" && message.trim() ? message : fallback;
};
