export function Brand({ small }: { small?: boolean }) {
  return (
    <div className={'brand' + (small ? ' brand-small' : '')}>
      <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden>
        <defs>
          <linearGradient id="bg-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f6dc86" />
            <stop offset="1" stopColor="#b8871c" />
          </linearGradient>
        </defs>
        <rect x="9" y="6" width="17" height="24" rx="3" transform="rotate(-12 17 18)" fill="#1b3d33" stroke="url(#bg-g)" strokeWidth="1.6" />
        <rect x="15" y="9" width="17" height="24" rx="3" transform="rotate(10 23 21)" fill="#fbf6ea" stroke="url(#bg-g)" strokeWidth="1.6" />
        <path d="M23.6 16.5l1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.7 1.4.5-3-2.2-2.1 3-.4z" fill="url(#bg-g)" transform="rotate(10 23 21)" />
      </svg>
      <span className="brand-word">
        Table Games <b>OS</b>
      </span>
    </div>
  );
}
