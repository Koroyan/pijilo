export const MAX_PHOTOS = 6;
export const PHOTO_BYTES = 8 * 1024 * 1024;

export function validPhone(input: string) {
  return /^\+?[0-9]{8,15}$/.test(input.trim().replace(/[\s().-]/g, ""));
}
