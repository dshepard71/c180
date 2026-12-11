/**
 * Built-in high-contrast sample artwork (Welcome Mountain, Lake & Loon sign)
 * rendered as an SVG data URL so the user can test vectorizing, cutlines,
 * and Adobe Illustrator export immediately on first load.
 */
export const SAMPLE_WELCOME_LOON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 600" width="1200" height="600">
  <rect x="0" y="0" width="1200" height="600" fill="#FFFFFF" />
  <circle cx="672" cy="116" r="36" fill="none" stroke="#000000" stroke-width="10" />
  <!-- Mountains -->
  <path d="M 65 268 L 235 132 L 385 268 Z" fill="#FFFFFF" stroke="#000000" stroke-width="10" stroke-linejoin="round" />
  <path d="M 235 132 L 258 182 L 244 208 L 288 268 L 385 268 Z" fill="#000000" />
  <path d="M 595 268 L 835 106 L 1065 268 Z" fill="#FFFFFF" stroke="#000000" stroke-width="10" stroke-linejoin="round" />
  <path d="M 835 106 L 862 166 L 845 198 L 910 268 L 1065 268 Z" fill="#000000" />
  <path d="M 215 268 L 468 72 L 718 268 Z" fill="#FFFFFF" stroke="#000000" stroke-width="11" stroke-linejoin="round" />
  <path d="M 468 72 L 502 146 L 478 182 L 548 268 L 718 268 Z" fill="#000000" />
  <!-- Horizon -->
  <line x1="65" y1="268" x2="1135" y2="268" stroke="#000000" stroke-width="10" stroke-linecap="round" />
  <!-- Left Pines -->
  <path d="M 118 164 L 152 212 L 136 212 L 162 250 L 144 250 L 166 276 L 70 276 L 92 250 L 74 250 L 100 212 L 84 212 Z" fill="#000000" />
  <path d="M 192 192 L 218 228 L 206 228 L 228 276 L 156 276 L 178 228 L 166 228 Z" fill="#000000" />
  <!-- Right Pines -->
  <path d="M 1012 190 L 1038 226 L 1026 226 L 1048 276 L 976 276 L 998 226 L 986 226 Z" fill="#000000" />
  <path d="M 1084 164 L 1118 212 L 1102 212 L 1128 250 L 1110 250 L 1132 276 L 1036 276 L 1058 250 L 1040 250 L 1066 212 L 1050 212 Z" fill="#000000" />
  <!-- Ripples -->
  <g stroke="#000000" stroke-width="7" stroke-linecap="round">
    <line x1="125" y1="322" x2="295" y2="322" />
    <line x1="205" y1="348" x2="345" y2="348" />
    <line x1="825" y1="318" x2="1040" y2="318" />
    <line x1="785" y1="346" x2="965" y2="346" />
  </g>
  <!-- Loon -->
  <path d="M 432 368 C 448 346, 476 324, 524 322 C 562 320, 588 332, 608 328 C 622 325, 628 306, 628 290 C 628 276, 642 267, 660 268 C 674 269, 684 276, 690 282 L 744 290 L 688 298 C 678 304, 670 312, 666 326 C 662 341, 658 356, 648 368 Z" fill="#000000" />
  <circle cx="672" cy="282" r="5" fill="#FFFFFF" />
  <path d="M 632 310 C 644 308, 656 310, 664 314" fill="none" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round" />
  <g fill="#FFFFFF">
    <rect x="492" y="335" width="18" height="10" rx="3" />
    <rect x="520" y="333" width="18" height="10" rx="3" />
    <rect x="548" y="335" width="18" height="10" rx="3" />
    <rect x="478" y="350" width="18" height="10" rx="3" />
    <rect x="506" y="350" width="18" height="10" rx="3" />
    <rect x="534" y="350" width="18" height="10" rx="3" />
  </g>
  <path d="M 385 372 C 460 379, 620 379, 718 372" fill="none" stroke="#000000" stroke-width="8" stroke-linecap="round" />
  <path d="M 445 390 C 515 395, 610 395, 675 390" fill="none" stroke="#000000" stroke-width="6" stroke-linecap="round" />
  <!-- Divider & WELCOME -->
  <line x1="78" y1="424" x2="1122" y2="424" stroke="#000000" stroke-width="8" stroke-linecap="round" />
  <text x="600" y="534" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="112" font-weight="900" letter-spacing="20" fill="#000000">WELCOME</text>
</svg>`;

export function getSampleWelcomeLoonUrl(): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(SAMPLE_WELCOME_LOON_SVG)}`;
}
