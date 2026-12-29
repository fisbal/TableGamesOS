"""The emoji font for devices that have only old emoji (TV sticks, older Androids): the signs our texts use, cut out of Noto Color Emoji.

Run again after using a new emoji:   pip install fonttools brotli
  npm pack @fontsource/noto-color-emoji && tar xzf fontsource-noto-color-emoji-*.tgz     (SIL Open Font License 1.1, Google)
  python3 scripts/emoji/build.py package/files/noto-color-emoji-emoji-400-normal.woff2
`src/client/ui/emoji.test.ts` fails when a sign is missing.
"""
import glob, re, subprocess, sys

# signs that every device has as plain letters, and that we use as such
PLAIN = set('←↑→↓↺↻⇄⇅✎✓✕✦★☁♠♣♥♦♚♛♜♝♞♟⛀⛶⚑◈⬒▶…·')
EMOJI = re.compile('[\U0001F000-\U0001FAFF\u2190-\u21FF\u2300-\u27BF\u2B00-\u2BFF\u25A0-\u25FF]')
used = set()
for f in glob.glob('src/**/*.ts*', recursive=True):
    if '.test.' not in f:
        used |= set(EMOJI.findall(open(f, encoding='utf8').read()))
used -= PLAIN
codes = sorted(map(ord, used))
subprocess.run([sys.executable, '-m', 'fontTools.subset', sys.argv[1], '--unicodes=' + ','.join(f'{c:X}' for c in codes + [0xFE0F]),
                '--flavor=woff2', '--layout-features=*', '--output-file=src/client/ui/emoji.woff2'], check=True)
css = ', '.join(f'U+{c:X}' for c in codes + [0xFE0F])
open('src/client/ui/emoji.css', 'w').write(f"""/* made by scripts/emoji/build.py: do not change by hand. Switched on by ui/emoji.ts. */
@font-face {{ font-family: 'Our Emoji'; src: url('./emoji.woff2') format('woff2') tech(color-COLRv1); unicode-range: {css}; font-display: block; }}
:root.own-emoji {{ --f-display: 'Cinzel', 'Trajan Pro', 'Our Emoji', Georgia, serif; --f-body: 'Figtree Variable', 'Figtree', 'Our Emoji', 'Segoe UI', system-ui, sans-serif; }}
""")
print(len(codes), 'signs')
