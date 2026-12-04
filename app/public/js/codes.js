// codes.js - turns GCAT's short Type and Status codes into readable English.
// Display only: the database still stores the original codes.
// Load this after common.js and before the scripts that draw tables.
//
// Meanings come from the official GCAT documentation by Jonathan McDowell:
//   Type:   https://planet4589.org/space/gcat/web/intro/type.html
//   Status: https://planet4589.org/space/gcat/web/intro/phases.html

// ---------------- Type ----------------
// Type is a code of up to 12 characters, and each position means something different.
// We translate the three most useful positions:
//   1st char = what kind of object it is
//   2nd char = a modifier (crewed, rocket stage number, ...)
//   4th char = a more specific subtype (fairing, ASAT debris, ...)
// A blank or '-' in any position means "nothing here".

// 1st character: coarse type
const TYPE_CLASS = {
  P: 'Payload',
  C: 'Component',
  R: 'Rocket stage',
  D: 'Debris',
  S: 'Suborbital payload',
  X: 'Deleted entry',
  Z: 'Spurious entry',
};

// 1st + 2nd characters together: modifier. Only these pairs are defined by GCAT.
// (Rocket stages R1-R5 give the stage number, handled in describeType.)
const TYPE_MODIFIER = {
  PA: 'alias entry',
  PH: 'crewed',
  SH: 'crewed',
  PP: 'pressurized, uncrewed',
  CP: 'pressurized, uncrewed',
  SP: 'pressurized, uncrewed',
  PX: 'non-standard',
  CX: 'non-standard',
  SX: 'special case',
  CC: 'cargo placeholder',
  CD: 'deployer',
};

// 4th character: subtype
const TYPE_SUBTYPE = {
  A: 'adapter / support structure',
  B: 'battery explosion',
  C: 'calibration / test object',
  D: 'dummy satellite',
  E: 'tethered spacesuit',
  F: 'fairing / cover',
  G: 'general debris',
  H: 'human spaceflight related',
  I: 'accidental collision',
  J: 'insulation / soft material',
  K: 'solid motor slag',
  L: 'released after landing',
  M: 'jettisoned motor or tank',
  N: 'nuclear reactor / RTG',
  O: 'released at orbit insertion',
  P: 'propulsion breakup',
  Q: 'aerodynamic breakup',
  R: 'reentry vehicle',
  S: 'subsatellite',
  T: 'ejected payload section',
  U: 'untethered spacewalk',
  V: 'ejection mechanism',
  W: 'weapons test / ASAT',
  X: 'unknown nature',
  Y: 'yo-yo despin device',
  Z: 'self-destruct breakup',
};

// returns the character at position i, or '' if it is blank or '-'
function codeChar(code, i) {
  const ch = code.charAt(i);
  return ch === ' ' || ch === '-' ? '' : ch;
}

// "R2"       -> "Rocket stage (stage 2)"
// "D   W"    -> "Debris (weapons test / ASAT)"
// "PH"       -> "Payload (crewed)"
// unknown    -> the raw code, so nothing is ever hidden
function describeType(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return '—';
  const code = String(raw);

  const main = TYPE_CLASS[codeChar(code, 0).toUpperCase()];
  if (!main) return code.trim();

  const extras = [];
  const first = codeChar(code, 0).toUpperCase();
  const modifier = codeChar(code, 1);
  if (first === 'R' && /[1-5]/.test(modifier)) extras.push(`stage ${modifier}`);
  else if (TYPE_MODIFIER[first + modifier]) extras.push(TYPE_MODIFIER[first + modifier]);

  const subtype = TYPE_SUBTYPE[codeChar(code, 3)];
  if (subtype) extras.push(subtype);

  return extras.length ? `${main} (${extras.join(', ')})` : main;
}

// ---------------- Status ----------------
// Status is the event that ended this object's current phase.
// Some codes have two words, e.g. "AR IN".

const STATUS_NAMES = {
  // still up there
  'O': 'In orbit',
  'OX': 'In orbit (probably), lost track',
  'AO': 'In orbit, attached to another object',
  'AO IN': 'In orbit, inside another object',
  'UDK': 'Undocked',
  'REL': 'Released',
  'DEP': 'Deployed on surface',
  'TO': 'Took off from small body',
  'TOA': 'Took off attached',
  'ALO': 'Took off attached',          // old name for TOA

  // something happened to it in orbit
  'E': 'Exploded',
  'N': 'Renamed / new owner',
  'NA': 'Renamed while attached',
  'LEASE': 'Leased',
  'C': 'Collided',

  // came back down
  'R': 'Reentered (natural decay)',
  'D': 'Deorbited (controlled)',
  'L': 'Landed',
  'LF': 'Failed landing',
  'S': 'Suborbital, reentered',
  'AS': 'Suborbital, reentered attached',
  'AR': 'Reentered attached',
  'AR IN': 'Reentered inside another object',
  'AL': 'Landed attached',
  'AL IN': 'Landed inside another object',
  'TX': 'Transmission ended (on surface)',
  'F': 'Launch failure',
  'AF': 'Launch failure, attached',

  // went to deep space
  'DSO': 'Left for deep space',
  'DSA': 'Left for deep space, attached',
  'DSA IN': 'Left for deep space, inside another object',
  'LO': 'Lifted off from another world',
  'LOA': 'Lifted off from another world, attached',
  'EO': 'Escaped',
  'EAO': 'Escaped, attached',
  'EN': 'Planetary encounter',
  'OI': 'Orbit insertion',
  'OE': 'Orbit escape',

  // moved to / joined another object
  'DK': 'Docked',
  'GRP': 'Grappled',
  'ATT': 'Attached to another object',
  'TFR': 'Transferred',
  'TFR E': 'Transferred to exterior',
  'TFR IN': 'Transferred to interior',
  'EVA DP': 'Spacewalk (depress)',
  'EVA RP': 'Spacewalk (repress)',
  'REFLT': 'Reflown under new number',

  // bad catalog entry
  'ERR': 'Catalog error',

  // not a GCAT code: our decay trigger sets this (see doc/advanced_programs.sql)
  'DECAYED': 'Decayed',
};

// "R" -> "Reentered (natural decay)". Unknown codes are shown as-is.
function describeStatus(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return '—';
  const code = String(raw).trim().replace(/\s+/g, ' ').toUpperCase();
  return STATUS_NAMES[code] ?? String(raw).trim();
}

// ---------------- table helper ----------------
// a <td> showing the readable text, with the original code in a hover tooltip
function codeCell(readable, raw) {
  const td = cell(readable);
  if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
    td.title = `Code: ${String(raw).trim()}`;
  }
  return td;
}
