import type { Logger } from '@akeed/shared/logging';
import { type AuthenticatedUser, createAccessToken, decodeAccessToken } from '../../core/auth.ts';
import type { Config } from '../../core/config.ts';
import { AuthError, ConflictError, SignupNeededError, TooManyAttemptsError } from '../../core/exceptions.ts';
import type { ILoginAttemptRepository, IUserRepository } from '../../infrastructure/irepositories/iuser-repository.ts';
import type { TokenDTO, UserDTO } from '../dtos/user-dto.ts';
import type { GoogleInput, IAuthService, RegisterInput } from '../iservices/iauth-service.ts';
import type { IGoogleVerifier } from '../iservices/igoogle-verifier.ts';
import type { IPasswordHasher } from '../iservices/ipassword-hasher.ts';

const WRONG_PASSWORDS = 10;
const WAIT_MINUTES = 15;

export class AuthService implements IAuthService {
  constructor(
    private readonly users: IUserRepository,
    private readonly attempts: ILoginAttemptRepository,
    private readonly hasher: IPasswordHasher,
    private readonly verifier: IGoogleVerifier,
    private readonly config: Config,
    private readonly logger: Logger,
  ) {}

  async register(input: RegisterInput): Promise<TokenDTO> {
    const user = await this.users.create({
      email: input.email.toLowerCase(),
      name: input.name,
      role: input.role,
      shop_name: input.role === 'shop' ? (input.shop_name ?? input.name) : null,
      password_hash: await this.hasher.hash(input.password),
    });
    if (!user) throw new ConflictError('An account with this email already exists');
    return this.tokenFor(user);
  }

  async login(address: string, password: string): Promise<TokenDTO> {
    const email = address.toLowerCase();
    const now = new Date();
    const since = new Date(now.getTime() - WAIT_MINUTES * 60_000).toISOString();
    if ((await this.attempts.failures(email, since)) >= WRONG_PASSWORDS) throw new TooManyAttemptsError();

    const found = await this.users.getCredentials(email);
    const isRight = await this.hasher.verify(password, found?.password_hash ?? null);
    if (!found || !isRight) {
      await this.attempts.add(email, now.toISOString(), since);
      throw new AuthError('Invalid email or password');
    }
    await this.attempts.clear(email);
    return this.tokenFor(found.user);
  }

  // One button for sign-in and sign-up. A new person first gets SignupNeededError, then sends the
  // same token again with the role.
  async google({ id_token, role, shop_name }: GoogleInput): Promise<TokenDTO> {
    const person = await this.verifier.verify(id_token);
    const user = await this.users.getByGoogle(person.sub);
    if (user) return this.tokenFor(user);

    const found = await this.users.getCredentials(person.email);
    if (found?.google_sub) throw new ConflictError('This email belongs to another Google account');
    if (found) return this.takeOver(found.user, person.sub);

    if (!role) throw new SignupNeededError({ email: person.email, name: person.name });
    const created = await this.users.create({
      email: person.email,
      name: person.name,
      role,
      shop_name: role === 'shop' ? (shop_name ?? person.name) : null,
      google_sub: person.sub,
    });
    if (!created) throw justCreated(); // a double click: the other request made the account
    return this.tokenFor(created);
  }

  async authenticate(token: string): Promise<AuthenticatedUser> {
    const claimed = await decodeAccessToken(token, this.config.JWT_SECRET);
    const user = await this.users.get(claimed.id);
    if (user?.token_version !== claimed.tokenVersion) throw new AuthError('Please sign in again');
    return claimed;
  }

  async getMe(userId: number): Promise<UserDTO> {
    const user = await this.users.get(userId);
    if (!user) throw new AuthError('Account no longer exists');
    return user;
  }

  // Anybody can register an email with a password, only its owner can sign in to it with Google. So
  // whoever had the account before loses it, with the accountants they let in.
  private async takeOver(user: UserDTO, googleSub: string): Promise<TokenDTO> {
    const moved = await this.users.moveToGoogle(user.id, googleSub);
    if (!moved) throw justCreated();
    this.logger.info('an account moved from a password to Google', { user: user.id });
    return this.tokenFor(moved, true);
  }

  private async tokenFor(user: UserDTO, passwordRemoved = false): Promise<TokenDTO> {
    const { JWT_SECRET, JWT_EXPIRES_MIN } = this.config;
    const who = { id: user.id, role: user.role, tokenVersion: user.token_version };
    return {
      access_token: await createAccessToken(who, JWT_SECRET, JWT_EXPIRES_MIN),
      token_type: 'bearer',
      expires_in: JWT_EXPIRES_MIN * 60,
      user,
      password_removed: passwordRemoved,
    };
  }
}

const justCreated = () => new ConflictError('This account was just created, please sign in again');
