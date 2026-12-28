import { ForbiddenError, NotFoundError } from '../../core/exceptions.ts';
import type { IShopRepository } from '../../infrastructure/irepositories/ishop-repository.ts';
import type { IUserRepository } from '../../infrastructure/irepositories/iuser-repository.ts';
import type { ShopMonthDTO } from '../dtos/shop-dto.ts';
import type { UserDTO } from '../dtos/user-dto.ts';
import type { IShopService } from '../iservices/ishop-service.ts';

export class ShopService implements IShopService {
  constructor(
    private readonly shops: IShopRepository,
    private readonly users: IUserRepository,
  ) {}

  listShops(userId: number, month: string): Promise<ShopMonthDTO[]> {
    return this.shops.listForUser(userId, month);
  }

  async listAccountants(userId: number, shopId: number): Promise<UserDTO[]> {
    await this.mustOwn(userId, shopId);
    return this.shops.listAccountants(shopId);
  }

  async addAccountant(userId: number, shopId: number, email: string): Promise<UserDTO> {
    await this.mustOwn(userId, shopId);
    const found = await this.users.getCredentials(email.toLowerCase());
    if (found?.user.role !== 'accountant') throw new NotFoundError('No accountant uses this email');
    await this.shops.addAccountant(shopId, found.user.id);
    return found.user;
  }

  async removeAccountant(userId: number, shopId: number, accountantId: number): Promise<void> {
    await this.mustOwn(userId, shopId);
    if (!(await this.shops.removeAccountant(shopId, accountantId))) {
      throw new NotFoundError('This shop has no such accountant');
    }
  }

  private async mustOwn(userId: number, shopId: number): Promise<void> {
    const shop = await this.shops.getForUser(shopId, userId);
    if (!shop) throw new NotFoundError('Shop not found');
    if (shop.owner_id !== userId) throw new ForbiddenError('Only the shop can choose its accountants');
  }
}
