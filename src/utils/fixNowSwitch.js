import { SWITCHES } from './switches.js';

/**
 * SRS-34 FR-9.1: the build switch of the button Fix now. Its value for a build is in switches.js. Only tests call the
 * setter; a test reads the sources to keep it so.
 */
let built = SWITCHES.fixNow;

export const fixNowBuilt = () => built;

export function setFixNowBuilt(value) {
  built = value === true;
}
