import type { GuestDTO, GuestReadingDTO, GuestStatusDTO } from '../dtos/guest-dto.ts';

export interface IGuestService {
  status(guest: GuestDTO): Promise<GuestStatusDTO>;
  samplePhoto(number: number): Uint8Array;
  readPhoto(guest: GuestDTO, data: Uint8Array): Promise<GuestReadingDTO>;
  readSample(guest: GuestDTO, number: number): Promise<GuestReadingDTO>;
}
