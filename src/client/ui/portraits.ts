/** Small pictures of the avatars, drawn from the 3D figures by scripts/make-portraits.mjs. */
const PICS = import.meta.glob<string>('./avatars/*.webp', { eager: true, import: 'default', query: '?url' });
export const portrait = (id: string) => PICS[`./avatars/${id}.webp`] ?? '';
