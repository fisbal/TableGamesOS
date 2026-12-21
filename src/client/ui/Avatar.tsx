export const AVATAR_COLORS = ['#e8b64a', '#4fb3e8', '#5ccf8f', '#e86f6f', '#b48cff', '#ff9f5a', '#4fd1c5', '#f06fb4', '#9fb34f', '#8a9bff'];

export function Avatar({ name, color, size = 36 }: { name: string; color: number; size?: number }) {
  const c = AVATAR_COLORS[color % AVATAR_COLORS.length];
  if (name.startsWith('🤖')) {
    // Robots: a steel face with glowing eyes, a grille mouth and an antenna, in the seat colour.
    return (
      <span className="avatar avatar-bot" style={{ width: size, height: size, ['--c' as any]: c }} aria-hidden>
        <span className="bot-eyes" />
        <span className="bot-mouth" />
      </span>
    );
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42, ['--c' as any]: c }} aria-hidden>
      {initials || '?'}
    </span>
  );
}
