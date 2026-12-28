import type { Logger } from '@akeed/shared/logging';
import { verifyWithJwks } from 'hono/jwt';
import { AuthError, GoogleUnavailableError } from '../../core/exceptions.ts';
import type { GoogleIdentityDTO } from '../dtos/user-dto.ts';
import type { IGoogleVerifier } from '../iservices/igoogle-verifier.ts';

const KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUER = /^(https:\/\/)?accounts\.google\.com$/;
const HOUR = 3_600_000;

type Keys = NonNullable<Parameters<typeof verifyWithJwks>[1]['keys']>;

/** Checks the token that the "Continue with Google" button gives to the browser. */
export class GoogleVerifier implements IGoogleVerifier {
  /** Google's public keys, kept for an hour. */
  private static kept: { keys: Keys; until: number } = { keys: [], until: 0 };

  constructor(
    private readonly clientId: string,
    private readonly logger: Logger,
    private readonly fetchImpl?: typeof fetch,
  ) {}

  async verify(idToken: string): Promise<GoogleIdentityDTO> {
    if (!this.clientId) throw new GoogleUnavailableError('Google sign-in is not set up (GOOGLE_CLIENT_ID)');
    const claims = await this.claims(idToken);
    const email = String(claims.email ?? '').trim().toLowerCase();
    if (!email || (claims.email_verified !== true && claims.email_verified !== 'true')) {
      throw new AuthError('Google has not verified this email');
    }
    const name = String(claims.name ?? '').trim() || (email.split('@')[0] as string);
    return { sub: claims.sub as string, email, name: name.slice(0, 120) };
  }

  private async claims(idToken: string): Promise<Record<string, unknown>> {
    const keys = await this.keys();
    try {
      const claims = await verifyWithJwks(idToken, {
        keys,
        allowedAlgorithms: ['RS256'],
        // Not from when it is valid, only until when: our clock may be a second behind Google's
        verification: { iss: ISSUER, aud: this.clientId, iat: false, nbf: false },
      });
      if (typeof claims.sub === 'string' && claims.sub && typeof claims.exp === 'number') return claims;
    } catch {
      // Whatever is wrong with it, it is not a sign-in
    }
    throw new AuthError('This Google sign-in is not valid');
  }

  private async keys(): Promise<Keys> {
    if (GoogleVerifier.kept.until > Date.now()) return GoogleVerifier.kept.keys;
    try {
      const response = await (this.fetchImpl ?? fetch)(KEYS_URL, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { keys } = await response.json<{ keys: Keys }>();
      GoogleVerifier.kept = { keys, until: Date.now() + HOUR };
      return keys;
    } catch (error) {
      this.logger.warn("Google's keys could not be fetched", { problem: (error as Error).message });
      throw new GoogleUnavailableError('Google cannot be reached right now');
    }
  }
}
