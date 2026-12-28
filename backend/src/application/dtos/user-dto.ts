export const USER_ROLES = ['shop', 'accountant'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface UserDTO {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  created_at: string;
  /** Raised to end every sign-in made before. */
  token_version: number;
}

export interface UserCredentialsDTO {
  user: UserDTO;
  /** null: signs in with Google. */
  password_hash: string | null;
  google_sub: string | null;
}

export interface NewUserDTO {
  email: string;
  name: string;
  role: UserRole;
  /** The shop to make with the account, or null for an accountant. */
  shop_name: string | null;
  password_hash?: string;
  google_sub?: string;
}

/** Who Google says this is. `sub` never changes, the email can. */
export interface GoogleIdentityDTO {
  sub: string;
  email: string;
  name: string;
}

export interface TokenDTO {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  user: UserDTO;
  /** A password account became a Google account just now, and its accountants were removed. */
  password_removed: boolean;
}
