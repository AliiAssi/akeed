/**
 * The photo as the models want it: "data:image/jpeg;base64,...". As bytes and not as text, because
 * Cloudflare gives us 10 ms per request, and a text of a million letters takes half of that.
 */
export type PhotoDTO = Uint8Array;

export interface VisionReplyDTO {
  text: string;
  model: string;
  seconds: number;
  finish: string | null;
  promptTokens: number;
  /** Includes the model's thinking. */
  totalTokens: number;
}
