export type SportId =
  | 'soccer'
  | 'basketball'
  | 'football'
  | 'baseball'
  | 'tennis'
  | 'volleyball'
  | 'hockey'
  | 'golf'
  | 'badminton';

export interface SportIconDef {
  id: SportId;
  label: string;
  /** ViewBox is always 0 0 100 100. Black shapes for #000000 laser engraving. */
  engraveSvgInner: string;
  /** Solid filled silhouette in 0 0 100 100 used to generate the outer red offset cutline cleanly. */
  silhouetteSvgInner: string;
}

export const SPORT_ICONS: SportIconDef[] = [
  {
    id: 'soccer',
    label: 'Soccer',
    silhouetteSvgInner: `<circle cx="50" cy="50" r="46" fill="#000000"/>`,
    engraveSvgInner: `
      <path fill="#000000" fill-rule="evenodd" d="M50 4 A46 46 0 1 0 50 96 A46 46 0 1 0 50 4 Z M50 10.5 A39.5 39.5 0 1 1 50 89.5 A39.5 39.5 0 1 1 50 10.5 Z"/>
      <polygon fill="#000000" points="50,33 66,45 60,64 40,64 34,45"/>
      <polygon fill="#000000" points="50,8 61,15 57,24 43,24 39,15"/>
      <polygon fill="#000000" points="89,37 83,49 74,45 77,32 86,29"/>
      <polygon fill="#000000" points="11,37 14,29 23,32 26,45 17,49"/>
      <polygon fill="#000000" points="76,84 65,86 64,75 74,69 82,75"/>
      <polygon fill="#000000" points="24,84 18,75 26,69 36,75 35,86"/>
      <path fill="none" stroke="#000000" stroke-width="3.4" stroke-linecap="round" d="M50 23 L50 34 M65 45 L75 43 M35 45 L25 43 M60 63 L67 74 M40 63 L33 74"/>
    `,
  },
  {
    id: 'basketball',
    label: 'Basketball',
    silhouetteSvgInner: `<circle cx="50" cy="50" r="46" fill="#000000"/>`,
    engraveSvgInner: `
      <circle cx="50" cy="50" r="43.5" fill="none" stroke="#000000" stroke-width="5.5"/>
      <line x1="50" y1="6.5" x2="50" y2="93.5" stroke="#000000" stroke-width="4.5"/>
      <line x1="6.5" y1="50" x2="93.5" y2="50" stroke="#000000" stroke-width="4.5"/>
      <path d="M18 19 C35 34 35 66 18 81" fill="none" stroke="#000000" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M82 19 C65 34 65 66 82 81" fill="none" stroke="#000000" stroke-width="4.5" stroke-linecap="round"/>
    `,
  },
  {
    id: 'football',
    label: 'Football',
    silhouetteSvgInner: `<g transform="rotate(-22 50 50)"><ellipse cx="50" cy="50" rx="46" ry="29" fill="#000000"/></g>`,
    engraveSvgInner: `
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="44" ry="27" fill="none" stroke="#000000" stroke-width="5.5"/>
        <path d="M23 26.5 L23 73.5" stroke="#000000" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M77 26.5 L77 73.5" stroke="#000000" stroke-width="5.5" stroke-linecap="round"/>
        <line x1="33" y1="50" x2="67" y2="50" stroke="#000000" stroke-width="4.8" stroke-linecap="round"/>
        <line x1="39" y1="42" x2="39" y2="58" stroke="#000000" stroke-width="4.2" stroke-linecap="round"/>
        <line x1="46.5" y1="42" x2="46.5" y2="58" stroke="#000000" stroke-width="4.2" stroke-linecap="round"/>
        <line x1="53.5" y1="42" x2="53.5" y2="58" stroke="#000000" stroke-width="4.2" stroke-linecap="round"/>
        <line x1="61" y1="42" x2="61" y2="58" stroke="#000000" stroke-width="4.2" stroke-linecap="round"/>
      </g>
    `,
  },
  {
    id: 'baseball',
    label: 'Baseball',
    silhouetteSvgInner: `<circle cx="50" cy="50" r="46" fill="#000000"/>`,
    engraveSvgInner: `
      <circle cx="50" cy="50" r="43.5" fill="none" stroke="#000000" stroke-width="5.5"/>
      <path d="M25 14 C40 32 40 68 25 86" fill="none" stroke="#000000" stroke-width="4" stroke-linecap="round"/>
      <path d="M75 14 C60 32 60 68 75 86" fill="none" stroke="#000000" stroke-width="4" stroke-linecap="round"/>
      <path d="M25 25 L34 22 M29 36 L38 34 M31 48 L40 48 M29 61 L38 63 M25 73 L34 76" stroke="#000000" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M75 25 L66 22 M71 36 L62 34 M69 48 L60 48 M71 61 L62 63 M75 73 L66 76" stroke="#000000" stroke-width="3.2" stroke-linecap="round"/>
    `,
  },
  {
    id: 'tennis',
    label: 'Tennis',
    silhouetteSvgInner: `<circle cx="50" cy="50" r="46" fill="#000000"/>`,
    engraveSvgInner: `
      <circle cx="50" cy="50" r="43.5" fill="none" stroke="#000000" stroke-width="5.5"/>
      <path d="M12 30 C35 33 44 58 29 88" fill="none" stroke="#000000" stroke-width="5" stroke-linecap="round"/>
      <path d="M71 12 C56 42 65 67 88 70" fill="none" stroke="#000000" stroke-width="5" stroke-linecap="round"/>
    `,
  },
  {
    id: 'volleyball',
    label: 'Volleyball',
    silhouetteSvgInner: `<circle cx="50" cy="50" r="46" fill="#000000"/>`,
    engraveSvgInner: `
      <circle cx="50" cy="50" r="43.5" fill="none" stroke="#000000" stroke-width="5.5"/>
      <path d="M50 50 C50 28 60 14 76 15" fill="none" stroke="#000000" stroke-width="4.2"/>
      <path d="M50 50 C68 60 79 74 71 88" fill="none" stroke="#000000" stroke-width="4.2"/>
      <path d="M50 50 C31 60 18 58 9 44" fill="none" stroke="#000000" stroke-width="4.2"/>
      <path d="M23 16 C35 28 45 36 62 30" fill="none" stroke="#000000" stroke-width="3.6"/>
      <path d="M13 31 C28 40 39 45 54 41" fill="none" stroke="#000000" stroke-width="3.6"/>
      <path d="M88 30 C76 41 67 51 64 67" fill="none" stroke="#000000" stroke-width="3.6"/>
      <path d="M92 48 C80 56 71 65 69 80" fill="none" stroke="#000000" stroke-width="3.6"/>
      <path d="M20 79 C32 72 44 68 58 72" fill="none" stroke="#000000" stroke-width="3.6"/>
      <path d="M34 90 C44 82 54 78 65 81" fill="none" stroke="#000000" stroke-width="3.6"/>
    `,
  },
  {
    id: 'hockey',
    label: 'Hockey',
    silhouetteSvgInner: `
      <path d="M12 16 L24 10 L76 74 L91 70 L93 84 L70 90 L57 77 Z" fill="#000000"/>
      <path d="M88 16 L76 10 L24 74 L9 70 L7 84 L30 90 L43 77 Z" fill="#000000"/>
      <ellipse cx="50" cy="80" rx="18" ry="10" fill="#000000"/>
    `,
    engraveSvgInner: `
      <path d="M15 16 L66 79 C68 82 72 83 76 82 L90 78 L88 70 L75 73 L23 11 Z" fill="#000000"/>
      <path d="M85 16 L34 79 C32 82 28 83 24 82 L10 78 L12 70 L25 73 L77 11 Z" fill="#000000"/>
      <ellipse cx="50" cy="77" rx="16" ry="7.5" fill="#000000"/>
      <path d="M34 77 L34 84 A16 7.5 0 0 0 66 84 L66 77" fill="#000000"/>
      <ellipse cx="50" cy="77" rx="12" ry="4" fill="none" stroke="#FFFFFF" stroke-width="2"/>
    `,
  },
  {
    id: 'golf',
    label: 'Golf',
    silhouetteSvgInner: `
      <circle cx="50" cy="39" r="34" fill="#000000"/>
      <path d="M37 70 L63 70 L55 79 L54 95 L46 95 L45 79 Z" fill="#000000"/>
    `,
    engraveSvgInner: `
      <circle cx="50" cy="39" r="31.5" fill="none" stroke="#000000" stroke-width="5"/>
      <circle cx="40" cy="24" r="2.8" fill="#000000"/>
      <circle cx="50" cy="21" r="2.8" fill="#000000"/>
      <circle cx="60" cy="24" r="2.8" fill="#000000"/>
      <circle cx="33" cy="34" r="2.8" fill="#000000"/>
      <circle cx="44" cy="34" r="2.8" fill="#000000"/>
      <circle cx="56" cy="34" r="2.8" fill="#000000"/>
      <circle cx="67" cy="34" r="2.8" fill="#000000"/>
      <circle cx="37" cy="45" r="2.8" fill="#000000"/>
      <circle cx="50" cy="45" r="2.8" fill="#000000"/>
      <circle cx="63" cy="45" r="2.8" fill="#000000"/>
      <circle cx="43" cy="56" r="2.8" fill="#000000"/>
      <circle cx="57" cy="56" r="2.8" fill="#000000"/>
      <path d="M37 72 L63 72 L54.5 80 L53.5 95 L46.5 95 L45.5 80 Z" fill="#000000"/>
    `,
  },
  {
    id: 'badminton',
    label: 'Badminton',
    silhouetteSvgInner: `
      <path d="M22 10 L78 10 L65 65 L64 78 A14 14 0 0 1 36 78 L35 65 Z" fill="#000000"/>
    `,
    engraveSvgInner: `
      <path d="M24 14 L38 64 L62 64 L76 14" fill="none" stroke="#000000" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/>
      <line x1="38" y1="12" x2="44" y2="64" stroke="#000000" stroke-width="3.6" stroke-linecap="round"/>
      <line x1="50" y1="11" x2="50" y2="64" stroke="#000000" stroke-width="3.6" stroke-linecap="round"/>
      <line x1="62" y1="12" x2="56" y2="64" stroke="#000000" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M27 28 L73 28 M32 45 L68 45" stroke="#000000" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M36 64 L64 64 L64 75 A14 14 0 0 1 36 75 Z" fill="#000000"/>
    `,
  },
];

export function getSportIcon(id: SportId): SportIconDef {
  return SPORT_ICONS.find((s) => s.id === id) || SPORT_ICONS[0];
}
