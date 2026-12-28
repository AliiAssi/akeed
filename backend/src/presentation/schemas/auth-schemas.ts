import * as z from 'zod';
import { type TokenDTO, USER_ROLES, type UserDTO } from '../../application/dtos/user-dto.ts';
import { email, name } from './common.ts';

const role = z.enum(USER_ROLES);
const aShopHasAName = {
  check: (body: { role: string | null; shop_name: string | null }) => body.role !== 'shop' || body.shop_name !== null,
  message: 'shop_name is required for a shop',
};

export const registerRequest = z
  .object({ email, password: z.string().trim().min(8).max(200), name, role, shop_name: name.nullable().default(null) })
  .refine(aShopHasAName.check, aShopHasAName.message);

export const loginRequest = z.object({ email, password: z.string().trim().min(1).max(200) });

/** `role` (and `shop_name` for a shop) only the first time, after the answer `signup_needed`. */
export const googleRequest = z
  .object({
    id_token: z.string().trim().min(1).max(8000),
    role: role.nullable().default(null),
    shop_name: name.nullable().default(null),
  })
  .refine(aShopHasAName.check, aShopHasAName.message);

export function userResponse({ id, email, name, role, created_at }: UserDTO) {
  return { id, email, name, role, created_at };
}

export function tokenResponse(token: TokenDTO) {
  return { ...token, user: userResponse(token.user) };
}
