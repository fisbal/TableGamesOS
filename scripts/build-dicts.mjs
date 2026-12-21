// Builds the Lettra word lists in public/dict/<lang>.txt from the MIT-licensed
// npm lists (an-array-of-english-words / an-array-of-french-words, from the Letterpress list).
// Words are upper-cased, accents removed, A–Z only, 3 to 15 letters (plus the two-letter lists below), sorted, then
// front-coded: each line is "<letters shared with the previous word, base 36><rest>".
// Run with: node scripts/build-dicts.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const norm = (w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae').toUpperCase();
// The source lists hold abbreviations among their two-letter entries (CG, KM, SJ…), so the
// two-letter words come from the lists that word-game clubs play with instead.
const TWO = {
  fr: 'AA AH AI AN AS AU AY BA BE BI BU CA CE CI DA DE DO DU EH EN ES ET EU EX FA FI GO HA HE HI HO IF IL IN JE KA LA LE LI LU MA ME MI MU NA NE NI NO NU OC OH OM ON OR OS OU PI PU QI RA RE RI RU SA SE SI SU TA TE TO TU UN US UT VA VE VU WU XI YA',
  en: 'AA AB AD AE AG AH AI AL AM AN AR AS AT AW AX AY BA BE BI BO BY DA DE DO ED EF EH EL EM EN ER ES EW EX FA FE GI GO HA HE HI HM HO ID IF IN IS IT JO KA KI LA LI LO MA ME MI MM MO MU MY NA NE NO NU OD OE OF OH OI OK OM ON OP OR OS OW OX OY PA PE PI PO QI RE SH SI SO TA TE TI TO UH UM UN UP US UT WE WO XI XU YA YE YO ZA',
};
for (const [lang, pkg] of [['en', 'an-array-of-english-words'], ['fr', 'an-array-of-french-words']]) {
  const words = [...new Set([...require(pkg).map(norm).filter((w) => /^[A-Z]{3,15}$/.test(w)), ...TWO[lang].split(' ')])].sort();
  let prev = '';
  const lines = words.map((w) => {
    let k = 0;
    while (k < prev.length && k < w.length && k < 35 && prev[k] === w[k]) k++;
    prev = w;
    return k.toString(36) + w.slice(k);
  });
  fs.writeFileSync(`public/dict/${lang}.txt`, lines.join('\n') + '\n');
  console.log(lang, words.length, 'words', (fs.statSync(`public/dict/${lang}.txt`).size / 1e6).toFixed(2), 'MB');
}
