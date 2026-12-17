import { useEffect, useRef } from "react";
import { loadGoogleIdentityServices } from "../../utils/googleIdentity";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }): void;
          renderButton(
            parent: HTMLElement,
            options: {
              theme?: string;
              size?: string;
              type?: string;
              shape?: string;
              text?: string;
              width?: number;
              logo_alignment?: string;
            },
          ): void;
        };
      };
    };
  }
}

interface GoogleSignInButtonProps {
  onCredential: (credential: string) => void;
  onError?: (message: string) => void;
  text?: "signin_with" | "signup_with" | "continue_with";
}

/**
 * Renders Google's official Identity Services button when
 * VITE_GOOGLE_CLIENT_ID is configured. Renders nothing otherwise.
 */
export default function GoogleSignInButton({
  onCredential,
  onError,
  text = "continue_with",
}: GoogleSignInButtonProps) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const containerRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onCredential, onError });

  useEffect(() => {
    callbacksRef.current = { onCredential, onError };
  });

  useEffect(() => {
    if (!clientId) return;

    let active = true;
    const container = containerRef.current;
    if (!container) return;

    loadGoogleIdentityServices()
      .then(() => {
        if (!active || !container || !window.google?.accounts?.id) return;

        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response.credential) {
              callbacksRef.current.onCredential(response.credential);
            } else {
              callbacksRef.current.onError?.(
                "Google sign-in did not return a credential. Please try again.",
              );
            }
          },
        });

        container.innerHTML = "";
        window.google.accounts.id.renderButton(container, {
          theme: "outline",
          size: "large",
          type: "standard",
          shape: "pill",
          text,
          width: Math.min(container.clientWidth || 320, 400),
          logo_alignment: "center",
        });
      })
      .catch(() => {
        if (active) {
          callbacksRef.current.onError?.(
            "Could not load Google sign-in. Check your connection and try again.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [clientId, text]);

  if (!clientId) return null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-white/20" />
        <span className="text-xs uppercase tracking-widest text-gray-300">
          or
        </span>
        <span className="h-px flex-1 bg-white/20" />
      </div>
      <div ref={containerRef} className="flex justify-center" />
    </div>
  );
}
