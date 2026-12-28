import type { ShopMonthDTO } from '../dtos/shop-dto.ts';
import type { UserDTO } from '../dtos/user-dto.ts';

export interface IShopService {
  listShops(userId: number, month: string): Promise<ShopMonthDTO[]>;
  listAccountants(userId: number, shopId: number): Promise<UserDTO[]>;
  addAccountant(userId: number, shopId: number, email: string): Promise<UserDTO>;
  removeAccountant(userId: number, shopId: number, accountantId: number): Promise<void>;
}
