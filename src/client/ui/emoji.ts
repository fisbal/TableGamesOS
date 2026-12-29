import './emoji.css';

/** Can this device draw one of the newest emoji we use, in colour? An empty box, or a drawing in one colour, means no. */
function hasNew(sign: string) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.font = '18px sans-serif';
    x.textBaseline = 'top';
    x.fillText(sign, 1, 1);
    const d = x.getImageData(0, 0, 24, 24).data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 60 && Math.max(d[i]!, d[i + 1]!, d[i + 2]!) - Math.min(d[i]!, d[i + 1]!, d[i + 2]!) > 24) return true;
    return false;
  } catch {
    return true;
  }
}

/** Old systems (TV sticks, Android 9) get our own small emoji font; on a TV always, so that every TV shows the same. iPhones cannot read it, and need it only when very old. */
export function ownEmoji(tv: boolean) {
  if (!tv && hasNew('🪜') && hasNew('🧊')) return;
  document.documentElement.classList.add('own-emoji');
  void document.fonts?.load("20px 'Our Emoji'", '🏆').catch(() => {});
}
