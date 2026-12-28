import type { PhotoDTO, VisionReplyDTO } from '../../dtos/vision-dto.ts';

/** A model that can look at a photo. */
export interface IVisionClient {
  readonly name: string;
  /** Throws a VisionUnavailableError. `signal` stops it, so that it does not go on using the quota. */
  ask(prompt: string, photo: PhotoDTO, signal?: AbortSignal): Promise<VisionReplyDTO>;
}
