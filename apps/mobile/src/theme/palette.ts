export interface Palette {
  background: string;
  surface: string;
  surfaceHigh: string;
  surfaceSunken: string;
  sidebar: string;
  border: string;
  borderStrong: string;
  text: string;
  textStrong: string;
  textSoft: string;
  textFaint: string;
  accent: string;
  accentBright: string;
  accentDeep: string;
  accentSoft: string;
  onAccent: string;
  positive: string;
  positiveSoft: string;
  attention: string;
  attentionSoft: string;
  danger: string;
  dangerSoft: string;
  overlay: string;
}

export const darkPalette: Palette = {
  background: '#121317',
  surface: '#191A1F',
  surfaceHigh: '#212228',
  surfaceSunken: '#15161A',
  sidebar: '#16171B',
  border: '#2A2B32',
  borderStrong: '#383A42',
  text: '#E7E8EB',
  textStrong: '#F1F2F4',
  textSoft: '#A3A7B0',
  textFaint: '#6E737D',
  accent: '#6B93FF',
  accentBright: '#8DADFF',
  accentDeep: '#3A4257',
  accentSoft: 'rgba(107, 147, 255, 0.14)',
  onAccent: '#FFFFFF',
  positive: '#4CC38A',
  positiveSoft: 'rgba(76, 195, 138, 0.12)',
  attention: '#E0A43C',
  attentionSoft: 'rgba(224, 164, 60, 0.12)',
  danger: '#F27474',
  dangerSoft: 'rgba(242, 116, 116, 0.12)',
  overlay: 'rgba(10, 12, 16, 0.6)',
};

export const lightPalette: Palette = {
  background: '#F6F7F9',
  surface: '#FFFFFF',
  surfaceHigh: '#F3F4F6',
  surfaceSunken: '#FFFFFF',
  sidebar: '#FBFBFC',
  border: '#E5E7EB',
  borderStrong: '#D5D9E0',
  text: '#1E2430',
  textStrong: '#111827',
  textSoft: '#5F6674',
  textFaint: '#767F8C',
  accent: '#3F6FE8',
  accentBright: '#2F5BD0',
  accentDeep: '#CBD5E1',
  accentSoft: 'rgba(63, 111, 232, 0.09)',
  onAccent: '#FFFFFF',
  positive: '#15803D',
  positiveSoft: 'rgba(21, 128, 61, 0.09)',
  attention: '#B7791F',
  attentionSoft: 'rgba(183, 121, 31, 0.09)',
  danger: '#C93131',
  dangerSoft: 'rgba(201, 49, 49, 0.08)',
  overlay: 'rgba(10, 12, 16, 0.45)',
};
