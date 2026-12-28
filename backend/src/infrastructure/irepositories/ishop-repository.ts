import type { ShopDTO, ShopMonthDTO } from '../../application/dtos/shop-dto.ts';
import type { UserDTO } from '../../application/dtos/user-dto.ts';

export interface IShopRepository {
  /** null if there is none, or if this user is neither its owner nor its accountant. */
  getForUser(shopId: number, userId: number): Promise<ShopDTO | null>;
  listForUser(userId: number, month: string): Promise<ShopMonthDTO[]>;
  listAccountants(shopId: number): Promise<UserDTO[]>;
  addAccountant(shopId: number, userId: number): Promise<void>;
  removeAccountant(shopId: number, userId: number): Promise<boolean>;
}
