// The turns of the user that are not over: from the message until the reply, the review decision and the review round
// are done. $isStreaming is false in the gap between them.
import { atom } from 'nanostores';

export const $openUserTurns = atom(0);
