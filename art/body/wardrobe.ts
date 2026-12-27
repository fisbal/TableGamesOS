/** What everybody wears below the painted collar. The top takes the colour of the picture unless `top` says otherwise. */
export interface Outfit {
  kind: 'sweater' | 'shirt' | 'blouse';
  top?: string;
  /** false: smooth cloth, no stitches */
  knit?: false;
  /** trousers, or the skirt */
  legs: string;
  skirt?: true;
  tights?: string;
  shoe: 'sneakers' | 'shoes';
  shoes: string;
}
export const WARDROBE: Record<string, Outfit> = {
  luna: { kind: 'sweater', legs: '#4a5a78', shoe: 'sneakers', shoes: '#f2ece2' },
  coco: { kind: 'sweater', knit: false, legs: '#2f3340', shoe: 'sneakers', shoes: '#f4b63f' },
  ruby: { kind: 'sweater', legs: '#30343f', shoe: 'shoes', shoes: '#4a2418' },
  maya: { kind: 'sweater', legs: '#4f6f98', shoe: 'sneakers', shoes: '#f5efe6' },
  kira: { kind: 'sweater', knit: false, legs: '#8a4a63', shoe: 'shoes', shoes: '#26222a' },
  jade: { kind: 'sweater', knit: false, legs: '#f1e4d2', shoe: 'shoes', shoes: '#a5623f' },
  nova: { kind: 'sweater', legs: '#5b7396', shoe: 'sneakers', shoes: '#f2ece2' },
  regina: { kind: 'sweater', knit: false, legs: '#5a5f6e', skirt: true, tights: '#c9a48f', shoe: 'shoes', shoes: '#1d2238' },
  stella: { kind: 'shirt', legs: '#e9dfcc', shoe: 'sneakers', shoes: '#d9583f' },
  pixel: { kind: 'sweater', knit: false, legs: '#23262e', shoe: 'shoes', shoes: '#b3262e' },
  rex: { kind: 'sweater', legs: '#3f4f6b', shoe: 'sneakers', shoes: '#e8dfd0' },
  ace: { kind: 'sweater', legs: '#6b5540', shoe: 'shoes', shoes: '#5a3420' },
  milo: { kind: 'sweater', legs: '#8a7a5f', shoe: 'shoes', shoes: '#4a2c1c' },
  ziggy: { kind: 'sweater', legs: '#35507c', shoe: 'sneakers', shoes: '#f3eee4' },
  kenzo: { kind: 'sweater', knit: false, legs: '#2b2f38', shoe: 'sneakers', shoes: '#e9e6e1' },
  gusto: { kind: 'sweater', knit: false, legs: '#2f4a73', shoe: 'shoes', shoes: '#6b3d22' },
  duke: { kind: 'sweater', legs: '#7d6a50', shoe: 'sneakers', shoes: '#3b3b40' },
  marin: { kind: 'sweater', legs: '#5d5a58', shoe: 'shoes', shoes: '#3a2318' },
  turbo: { kind: 'sweater', knit: false, legs: '#c9b28c', shoe: 'sneakers', shoes: '#f1ede6' },
  bolt: { kind: 'sweater', legs: '#4b4f59', shoe: 'shoes', shoes: '#1b1a1c' },
};
