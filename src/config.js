// Unit, weapon and faction data. Ranges are compressed (1 game metre ~ 4 real metres at range).

export const WEAPONS = {
  rifle:   { label: 'Rifle',  range: 90,  interval: 2.4, burst: 1, acc: 0.38, dmg: [55, 110], moveAcc: 0.3,  supp: 8,  snd: 'rifle' },
  smg:     { label: 'SMG',    range: 48,  interval: 1.4, burst: 4, acc: 0.30, dmg: [28, 48],  moveAcc: 0.65, supp: 5,  snd: 'smg' },
  lmg:     { label: 'LMG',    range: 100, interval: 1.7, burst: 6, acc: 0.20, dmg: [40, 75],  moveAcc: 0.15, supp: 9,  snd: 'mg' },
  hmg:     { label: 'HMG',    range: 125, interval: 1.1, burst: 8, acc: 0.21, dmg: [40, 80],  moveAcc: 0,    supp: 12, snd: 'mg', setup: 2.2 },
  atrifle: { label: 'AT rifle', range: 95, interval: 3.6, burst: 1, acc: 0.4, dmg: [70, 120], moveAcc: 0,    supp: 6,  snd: 'atr', setup: 1.2, pen: 52, shellDmg: 45, cal: 14 },
  schreck: { label: 'Panzerschreck', range: 80, interval: 7.5, burst: 1, acc: 0.5, dmg: [0, 0], moveAcc: 0,  supp: 0,  snd: 'rocket', setup: 1.0, pen: 215, shellDmg: 170, cal: 88, rocket: true, vehOnly: true, he: { r: 3, dmg: 90 } },
  mortar:  { label: 'Mortar', range: 200, min: 40, interval: 5.5, burst: 1, acc: 1, dmg: [0, 0], moveAcc: 0, supp: 0, snd: 'mortar', setup: 3, indirect: true, he: { r: 9, dmg: 150 } },
  vmg:     { label: 'MG',     range: 105, interval: 1.2, burst: 6, acc: 0.2,  dmg: [40, 75],  moveAcc: 0.5,  supp: 10, snd: 'mg' },
};

const GER_PAINT = 0xa39664, GER_DARK = 0x6f6846;
const SOV_PAINT = 0x47603a, SOV_DARK = 0x2f4127;

export const FACTIONS = {
  ger: {
    name: 'Wehrmacht', adj: 'German',
    uniform: 0x5f6a60, helmet: 0x3f4640, pack: 0x4a4636, tracer: 0xffd77a,
    order: ['rifle', 'assault', 'mg', 'atinf', 'mortar', 'atgun', 'light', 'td', 'medium', 'heavy'],
    units: {
      rifle:   { kind: 'squad', name: 'Grenadier Squad', short: 'GREN', cost: 180, members: ['smg', 'lmg', 'rifle', 'rifle', 'rifle', 'rifle', 'rifle', 'rifle'], grenades: 1, atg: 0, faust: 2, desc: 'Riflemen with an MG 42 and two Panzerfausts.' },
      assault: { kind: 'squad', name: 'Sturm Squad', short: 'STURM', cost: 220, members: ['smg', 'smg', 'smg', 'smg', 'smg', 'lmg'], grenades: 3, atg: 1, desc: 'Submachine guns and grenades for close assault.' },
      mg:      { kind: 'squad', name: 'MG 42 Team', short: 'HMG', cost: 160, members: ['hmg', 'rifle', 'rifle'], grenades: 0, atg: 0, desc: 'Tripod machine gun. Pins infantry at long range.' },
      atinf:   { kind: 'squad', name: 'Panzerschreck Team', short: 'PzSchr', cost: 200, members: ['schreck', 'schreck', 'smg'], grenades: 1, atg: 1, desc: 'Rocket launchers. Kills any tank inside 80 m.' },
      mortar:  { kind: 'squad', name: '8 cm Mortar Team', short: 'MORT', cost: 200, members: ['mortar', 'rifle', 'rifle'], grenades: 0, atg: 0, desc: 'Indirect fire on anything your troops can see.' },
      atgun:   { kind: 'vehicle', cls: 'gun', name: '7.5 cm Pak 40', short: 'PaK 40', cost: 270, pop: 3, L: 3.6, W: 2.0, H: 1.2, speed: 1.6, turn: 0.55, traverse: 0.45,
                 armor: { f: 6, s: 3, r: 0 }, hp: 80, crew: 4, paint: GER_PAINT, dark: GER_DARK,
                 gun: { cal: 75, pen: 138, reload: 4.6, range: 175, he: { r: 8, dmg: 160 }, bl: 3.3, br: 0.07, brake: true }, desc: 'Towed anti-tank gun. Deadly in ambush, helpless when flanked.' },
      light:   { kind: 'vehicle', cls: 'car', name: 'Sd.Kfz. 222', short: 'SdKfz 222', cost: 280, pop: 4, L: 4.6, W: 2.0, H: 1.35, speed: 15, turn: 1.0, tTurn: 1.3,
                 armor: { f: 14, s: 8, r: 8, tf: 10, ts: 8, tr: 8 }, hp: 110, crew: 3, paint: GER_PAINT, dark: GER_DARK,
                 gun: { cal: 20, pen: 40, reload: 0.75, range: 120, he: { r: 2.2, dmg: 70 }, bl: 1.3, br: 0.03 }, mg: true, desc: 'Fast scout car with a 2 cm autocannon.' },
      td:      { kind: 'vehicle', cls: 'td', name: 'StuG III Ausf. G', short: 'StuG III', cost: 500, pop: 6, L: 5.6, W: 2.9, H: 1.25, speed: 9, turn: 0.75, traverse: 0.2,
                 armor: { f: 80, s: 30, r: 30 }, hp: 280, crew: 4, paint: GER_PAINT, dark: GER_DARK, wheels: 6, skirts: true, casemate: { l: 2.4, h: 0.75, z: 0.2 },
                 gun: { cal: 75, pen: 135, reload: 5.2, range: 170, he: { r: 8, dmg: 160 }, bl: 3.2, br: 0.075, brake: true }, mg: false, desc: 'Low turretless assault gun. Strong front, weak flanks.' },
      medium:  { kind: 'vehicle', cls: 'tank', name: 'Panzer IV Ausf. H', short: 'Pz IV', cost: 620, pop: 7, L: 5.9, W: 2.9, H: 1.55, speed: 9.5, turn: 0.8, tTurn: 0.6,
                 armor: { f: 80, s: 30, r: 20, tf: 50, ts: 30, tr: 30 }, hp: 300, crew: 5, paint: GER_PAINT, dark: GER_DARK, wheels: 8, skirts: true,
                 turret: { shape: 'box', l: 2.5, w: 1.9, h: 0.75, z: 0.1 },
                 gun: { cal: 75, pen: 135, reload: 5.5, range: 170, he: { r: 8, dmg: 160 }, bl: 3.4, br: 0.075, brake: true }, mg: true, desc: 'Workhorse medium tank with the long 7.5 cm gun.' },
      heavy:   { kind: 'vehicle', cls: 'tank', name: 'Tiger I', short: 'Tiger', cost: 980, pop: 10, L: 6.4, W: 3.6, H: 1.75, speed: 8, turn: 0.6, tTurn: 0.4,
                 armor: { f: 100, s: 80, r: 80, tf: 100, ts: 80, tr: 80 }, hp: 460, crew: 5, paint: GER_PAINT, dark: GER_DARK, wheels: 8,
                 turret: { shape: 'round', l: 2.9, w: 2.4, h: 0.85, z: -0.1 },
                 gun: { cal: 88, pen: 168, reload: 7, range: 185, he: { r: 9.5, dmg: 190 }, bl: 4.3, br: 0.095, brake: true }, mg: true, desc: 'Heavy tank. Thick armour all round and the 8.8 cm.' },
    },
  },
  sov: {
    name: 'Red Army', adj: 'Soviet',
    uniform: 0x8c7d50, helmet: 0x4a5236, pack: 0x6a6040, tracer: 0xa8ff9a,
    order: ['rifle', 'assault', 'mg', 'atinf', 'mortar', 'atgun', 'light', 'td', 'medium', 'heavy'],
    units: {
      rifle:   { kind: 'squad', name: 'Rifle Section', short: 'RIFLE', cost: 170, members: ['smg', 'lmg', 'rifle', 'rifle', 'rifle', 'rifle', 'rifle', 'rifle', 'rifle'], grenades: 1, atg: 1, desc: 'Nine riflemen with a DP-28 and anti-tank grenades.' },
      assault: { kind: 'squad', name: 'Shock Troops', short: 'SHOCK', cost: 215, members: ['smg', 'smg', 'smg', 'smg', 'smg', 'smg', 'lmg'], grenades: 3, atg: 1, desc: 'PPSh submachine gunners for close assault.' },
      mg:      { kind: 'squad', name: 'Maxim MG Team', short: 'HMG', cost: 160, members: ['hmg', 'rifle', 'rifle'], grenades: 0, atg: 0, desc: 'Wheeled heavy machine gun. Pins infantry at long range.' },
      atinf:   { kind: 'squad', name: 'PTRS Tank Hunters', short: 'PTRS', cost: 170, members: ['atrifle', 'atrifle', 'atrifle', 'smg'], grenades: 1, atg: 3, desc: 'AT rifles for light armour and flanks, plus AT grenades.' },
      mortar:  { kind: 'squad', name: '82 mm Mortar Team', short: 'MORT', cost: 200, members: ['mortar', 'rifle', 'rifle'], grenades: 0, atg: 0, desc: 'Indirect fire on anything your troops can see.' },
      atgun:   { kind: 'vehicle', cls: 'gun', name: '76 mm ZiS-3', short: 'ZiS-3', cost: 240, pop: 3, L: 3.6, W: 2.0, H: 1.2, speed: 1.7, turn: 0.55, traverse: 0.45,
                 armor: { f: 6, s: 3, r: 0 }, hp: 80, crew: 4, paint: SOV_PAINT, dark: SOV_DARK,
                 gun: { cal: 76, pen: 98, reload: 4.2, range: 175, he: { r: 8.5, dmg: 165 }, bl: 3.0, br: 0.07, brake: true }, desc: 'Divisional gun. Good HE, adequate against medium armour.' },
      light:   { kind: 'vehicle', cls: 'tank', name: 'T-70', short: 'T-70', cost: 300, pop: 4, L: 4.3, W: 2.3, H: 1.2, speed: 12, turn: 1.0, tTurn: 0.9,
                 armor: { f: 55, s: 15, r: 15, tf: 40, ts: 25, tr: 25 }, hp: 160, crew: 2, paint: SOV_PAINT, dark: SOV_DARK, wheels: 5, sloped: true,
                 turret: { shape: 'round', l: 1.5, w: 1.3, h: 0.6, z: 0.1 },
                 gun: { cal: 45, pen: 62, reload: 3.4, range: 140, he: { r: 4.5, dmg: 110 }, bl: 1.9, br: 0.05 }, mg: true, desc: 'Light tank. Cheap infantry support with a 45 mm gun.' },
      td:      { kind: 'vehicle', cls: 'td', name: 'SU-85', short: 'SU-85', cost: 520, pop: 6, L: 6.0, W: 3.0, H: 1.3, speed: 10.5, turn: 0.75, traverse: 0.2,
                 armor: { f: 90, s: 50, r: 45 }, hp: 290, crew: 4, paint: SOV_PAINT, dark: SOV_DARK, wheels: 5, sloped: true, casemate: { l: 2.9, h: 0.9, z: 0.55 },
                 gun: { cal: 85, pen: 148, reload: 6, range: 175, he: { r: 8.5, dmg: 165 }, bl: 3.8, br: 0.085 }, mg: false, desc: 'Tank destroyer on the T-34 hull. Answers heavy armour.' },
      medium:  { kind: 'vehicle', cls: 'tank', name: 'T-34 Model 1943', short: 'T-34', cost: 540, pop: 7, L: 6.1, W: 3.0, H: 1.45, speed: 11.5, turn: 0.85, tTurn: 0.6,
                 armor: { f: 90, s: 52, r: 45, tf: 65, ts: 52, tr: 52 }, hp: 300, crew: 4, paint: SOV_PAINT, dark: SOV_DARK, wheels: 5, sloped: true,
                 turret: { shape: 'round', l: 2.2, w: 1.9, h: 0.75, z: 0.6 },
                 gun: { cal: 76, pen: 96, reload: 5, range: 165, he: { r: 8.5, dmg: 165 }, bl: 2.9, br: 0.075 }, mg: true, desc: 'Fast, sloped and plentiful. Must flank heavy tanks.' },
      heavy:   { kind: 'vehicle', cls: 'tank', name: 'IS-2', short: 'IS-2', cost: 1000, pop: 10, L: 6.8, W: 3.1, H: 1.5, speed: 8.5, turn: 0.6, tTurn: 0.38,
                 armor: { f: 150, s: 90, r: 60, tf: 110, ts: 90, tr: 90 }, hp: 480, crew: 4, paint: SOV_PAINT, dark: SOV_DARK, wheels: 6, sloped: true,
                 turret: { shape: 'round', l: 2.9, w: 2.3, h: 0.85, z: 0.75 },
                 gun: { cal: 122, pen: 192, reload: 11, range: 185, he: { r: 12, dmg: 240 }, bl: 4.8, br: 0.11, brake: true }, mg: true, desc: 'Breakthrough tank. Slow-loading 122 mm that ends arguments.' },
    },
  },
};

// stamp role + pop on every def
for (const f of Object.values(FACTIONS)) {
  for (const [k, d] of Object.entries(f.units)) {
    d.role = k;
    if (d.kind === 'squad') d.pop = Math.max(2, Math.round(d.members.length * 0.55));
  }
}

export const RULES = {
  startMP: 420,
  baseIncome: 3.2,
  pointIncome: 1.0,
  popCap: 80,
  tickets: 500,
  bleed: 0.36,
  captureRadius: 24,
  captureTime: 14,
};
