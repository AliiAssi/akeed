import type { AuthenticatedUser } from '../../core/auth.ts';
import type { TokenDTO, UserDTO, UserRole } from '../dtos/user-dto.ts';

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
  role: UserRole;
  shop_name: string | null;
}

export interface GoogleInput {
  id_token: string;
  /** Only the first time, after SignupNeededError. */
  role: UserRole | null;
  shop_name: string | null;
}

export interface IAuthService {
  register(input: RegisterInput): Promise<TokenDTO>;
  login(email: string, password: string): Promise<TokenDTO>;
  google(input: GoogleInput): Promise<TokenDTO>;
  authenticate(token: string): Promise<AuthenticatedUser>;
  getMe(userId: number): Promise<UserDTO>;
}
