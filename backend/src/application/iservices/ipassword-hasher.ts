export interface IPasswordHasher {
  hash(password: string): Promise<string>;
  /** null (an unknown email, or a Google account) is always false, after the same work. */
  verify(password: string, hash: string | null): Promise<boolean>;
}
