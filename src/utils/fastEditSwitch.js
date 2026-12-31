/**
 * SRS-34 FR-11: the build switch of fast edits. Off for everybody until the product owner has checked the labels of
 * S-6 (AC-26) and decided D-11. Only tests and the E2E checks call the setter; a test reads the sources to keep it so.
 */
let built = false;

export const fastEditsBuilt = () => built;

export function setFastEditsBuilt(value) {
  built = value === true;
}
