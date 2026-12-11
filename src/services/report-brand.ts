/** Original artwork stays unmodified; a small flat vector mark keeps print headers crisp. */
export const REPORT_LOGO_URL = '/assets/prakiva_logo.png';
export const REPORT_PALETTE = {
    charcoal:'#303436',graphite:'#383d3f',green:'#237448',blue:'#00a6c6',ink:'#303638',
    muted:'#666c6e',line:'#dedfe0',soft:'#f3f4f4',white:'#ffffff',
    coverText:'#d4d7d8',coverMuted:'#bfc7c1',
};
export const REPORT_KIND_COLORS = [REPORT_PALETTE.green,'#347f8a','#557d91','#74943c',REPORT_PALETTE.graphite,'#4d8064'];
// Flat interpretation of the original leaf, two water ribbons and three bubbles.
// Shared by preview and PDF. Coordinates use the original 1536 x 1024 artboard.
export const REPORT_MARK_PATHS = [
    'M 848 839 C 650 798 583 669 632 502 C 699 234 1102 323 1253 62 C 1298 411 1176 610 848 839 Z M 786 765 C 718 545 1105 492 1198 244 C 1113 418 817 515 786 765 Z',
    'M 186 598 C 425 327 610 819 848 840 C 607 829 393 454 186 598 Z',
    'M 153 687 C 401 467 590 743 842 856 C 1086 942 1302 864 1372 598 C 1371 1058 979 1084 688 921 C 451 771 385 611 153 687 Z',
];
export const REPORT_MARK_BUBBLES = [{x:1284,y:515,r:60},{x:1180,y:643,r:44},{x:1065,y:739,r:33}];
