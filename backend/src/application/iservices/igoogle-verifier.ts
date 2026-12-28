import type { GoogleIdentityDTO } from '../dtos/user-dto.ts';

export interface IGoogleVerifier {
  /** Who this token belongs to. Throws an AuthError if Google did not make it for us. */
  verify(idToken: string): Promise<GoogleIdentityDTO>;
}
