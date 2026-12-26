/**
 * PeerJS silently refuses a JSON message of 16,300 bytes or more, and the guest's table would freeze.
 * A long chat is what makes the table's picture that big, so the oldest lines are left out until it fits.
 */
import type { HostMsg } from '../shared/types';

export const LIMIT = 16_000;
const bytes = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length;

export function fit(msg: HostMsg): HostMsg {
  if (msg.t !== 'snapshot') return msg;
  let size = bytes(msg);
  if (size <= LIMIT) return msg;
  const chat = [...msg.snap.chat];
  while (size > LIMIT && chat.length > 1) size -= bytes(chat.shift()) + 1;
  return { ...msg, snap: { ...msg.snap, chat } };
}
