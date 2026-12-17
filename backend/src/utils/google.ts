import { OAuth2Client } from "google-auth-library";

const googleClient = new OAuth2Client();

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

/**
 * Verifies a Google Identity Services ID token (JWT) against our client ID.
 * google-auth-library checks the signature, issuer, expiry and audience.
 */
export const verifyGoogleIdToken = async (
  credential: string,
  clientId: string,
): Promise<GoogleProfile> => {
  const ticket = await googleClient.verifyIdToken({
    idToken: credential,
    audience: clientId,
  });

  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) {
    throw new Error("Google token is missing profile fields");
  }

  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: payload.email_verified === true,
    name: payload.name,
  };
};
