import type { NewUserDTO, UserCredentialsDTO, UserDTO } from '../../application/dtos/user-dto.ts';

export interface IUserRepository {
  get(userId: number): Promise<UserDTO | null>;
  getCredentials(email: string): Promise<UserCredentialsDTO | null>;
  getByGoogle(googleSub: string): Promise<UserDTO | null>;
  /** The account and its shop, or neither. null: the email or Google account is already used. */
  create(user: NewUserDTO): Promise<UserDTO | null>;
  /** Ends the password, every sign-in and every accountant. null: it is a Google account already. */
  moveToGoogle(userId: number, googleSub: string): Promise<UserDTO | null>;
}

/** Wrong passwords for one email. */
export interface ILoginAttemptRepository {
  failures(email: string, since: string): Promise<number>;
  add(email: string, now: string, since: string): Promise<void>;
  clear(email: string): Promise<void>;
  /** Old counts, with the emails in them. */
  forgetBefore(moment: string): Promise<void>;
}
