export interface ShopDTO {
  id: number;
  name: string;
  owner_id: number;
}

/** A shop with its month, as on the accountant's first screen. */
export interface ShopMonthDTO {
  id: number;
  name: string;
  received: number;
  approved: number;
  ready: number;
  needs_check: number;
  failed: number;
  reading: number;
}
