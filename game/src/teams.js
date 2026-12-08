// The two clubs, their kits and their shapes. Home positions are fractions of
// the pitch: x runs from a team's own goal (0) to the goal it attacks (1),
// y from the top touchline (0) to the bottom one (1). The engine mirrors them
// for whichever way a team is kicking, and swaps ends at half-time.

export const AURORA = {
  id: 'aurora',
  name: 'Aurora FC',
  short: 'AUR',
  formation: '4-4-2',
  kit: {
    shirt: '#8e1f2f',      // deep crimson
    shirtDark: '#6d1623',
    trim: '#d8b26a',       // old gold
    shorts: '#f3ead8',     // cream
    socks: '#8e1f2f',
    keeper: '#1f5c4d',
    keeperTrim: '#d8b26a',
  },
  players: [
    { n: 1,  name: 'Voss',     role: 'GK', x: 0.035, y: 0.50, pace: 0.82, skill: 0.86 },
    { n: 2,  name: 'Marino',   role: 'DF', x: 0.20,  y: 0.16, pace: 0.92, skill: 0.74 },
    { n: 5,  name: 'Hart',     role: 'DF', x: 0.16,  y: 0.38, pace: 0.85, skill: 0.78 },
    { n: 6,  name: 'Okafor',   role: 'DF', x: 0.16,  y: 0.62, pace: 0.88, skill: 0.76 },
    { n: 3,  name: 'Lindqvist',role: 'DF', x: 0.20,  y: 0.84, pace: 0.94, skill: 0.75 },
    { n: 7,  name: 'Reyes',    role: 'MF', x: 0.42,  y: 0.14, pace: 1.02, skill: 0.84 },
    { n: 8,  name: 'Kovac',    role: 'MF', x: 0.38,  y: 0.38, pace: 0.90, skill: 0.88 },
    { n: 10, name: 'Delacroix',role: 'MF', x: 0.44,  y: 0.62, pace: 0.93, skill: 0.94 },
    { n: 11, name: 'Tanaka',   role: 'MF', x: 0.42,  y: 0.86, pace: 1.04, skill: 0.85 },
    { n: 9,  name: 'Brandt',   role: 'FW', x: 0.62,  y: 0.40, pace: 0.97, skill: 0.90 },
    { n: 19, name: 'Solano',   role: 'FW', x: 0.64,  y: 0.60, pace: 1.00, skill: 0.87 },
  ],
};

export const NORTHGATE = {
  id: 'northgate',
  name: 'Northgate United',
  short: 'NOR',
  formation: '4-3-3',
  kit: {
    shirt: '#1d2f52',      // midnight navy
    shirtDark: '#14223d',
    trim: '#e8e4d8',
    shorts: '#1d2f52',
    socks: '#e8e4d8',
    keeper: '#c78a1b',     // amber
    keeperTrim: '#1d2f52',
  },
  players: [
    { n: 1,  name: 'Ashworth', role: 'GK', x: 0.035, y: 0.50, pace: 0.84, skill: 0.88 },
    { n: 2,  name: 'Petrov',   role: 'DF', x: 0.20,  y: 0.15, pace: 0.93, skill: 0.73 },
    { n: 4,  name: 'Grange',   role: 'DF', x: 0.16,  y: 0.39, pace: 0.84, skill: 0.77 },
    { n: 5,  name: 'Mbeki',    role: 'DF', x: 0.16,  y: 0.61, pace: 0.90, skill: 0.75 },
    { n: 3,  name: 'Sorensen', role: 'DF', x: 0.20,  y: 0.85, pace: 0.95, skill: 0.74 },
    { n: 6,  name: 'Ibarra',   role: 'MF', x: 0.36,  y: 0.50, pace: 0.89, skill: 0.86 },
    { n: 8,  name: 'Whitlock', role: 'MF', x: 0.43,  y: 0.30, pace: 0.92, skill: 0.85 },
    { n: 10, name: 'Ferro',    role: 'MF', x: 0.43,  y: 0.70, pace: 0.94, skill: 0.92 },
    { n: 7,  name: 'Diallo',   role: 'FW', x: 0.63,  y: 0.16, pace: 1.06, skill: 0.86 },
    { n: 9,  name: 'Kane',     role: 'FW', x: 0.66,  y: 0.50, pace: 0.96, skill: 0.91 },
    { n: 11, name: 'Varga',    role: 'FW', x: 0.63,  y: 0.84, pace: 1.03, skill: 0.85 },
  ],
};

export const DIFFICULTIES = [
  { id: 'amateur', label: 'Amateur', aiSpeed: 0.86, aiPress: 0.55, aiShot: 0.72, aiReact: 0.75 },
  { id: 'pro',     label: 'Pro',     aiSpeed: 0.97, aiPress: 0.85, aiShot: 0.88, aiReact: 0.92 },
  { id: 'legend',  label: 'Legend',  aiSpeed: 1.06, aiPress: 1.15, aiShot: 1.00, aiReact: 1.08 },
];

export const MATCH_LENGTHS = [
  { id: 'short', label: '2 min', seconds: 120 },
  { id: 'full',  label: '4 min', seconds: 240 },
  { id: 'long',  label: '6 min', seconds: 360 },
];
