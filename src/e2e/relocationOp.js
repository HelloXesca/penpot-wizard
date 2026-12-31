// E2E-only (SRS-25): the plugin's copy of the build switch of relocation. Only the trial probe imports it, and a
// production build drops both.
import { relocationBuilt, setRelocationBuilt } from '../utils/relocationSwitch.js'

/** @returns {boolean} the value it had, so that a trial can put it back */
export function switchRelocation(on) {
  const was = relocationBuilt()
  setRelocationBuilt(on)
  return was
}
