const GSI_SCRIPT_URL = "https://accounts.google.com/gsi/client";

let gsiPromise: Promise<void> | null = null;

/** Loads Google Identity Services once and resolves when `window.google` is ready. */
export const loadGoogleIdentityServices = (): Promise<void> => {
  if (window.google?.accounts?.id) return Promise.resolve();

  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GSI_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gsiPromise = null;
        script.remove();
        reject(new Error("Failed to load Google Identity Services"));
      };
      document.head.appendChild(script);
    });
  }

  return gsiPromise;
};
