/**
 * SRS-25 §9.4, the build switch of relocation (Plan the move, `plan-relocation`, its skill and the plugin's move
 * messages). Off for everybody until the faults of the Penpot test are repaired. Only tests and the E2E checks call the
 * setter; a test reads the sources to keep it so. No imports: the plugin bundle holds its own copy, with its own value.
 */
let built = false;
const listeners = new Set();

export const relocationBuilt = () => built;

/** For what is made once and kept, such as the list of agents. */
export const onRelocationSwitch = (listener) => { listeners.add(listener); };

export function setRelocationBuilt(value) {
  built = value === true;
  listeners.forEach((listener) => listener());
}
