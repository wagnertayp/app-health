/**
 * Tracks whether the admin is in (or just left) the arena, so going back to Agentes Octo
 * does not replay the welcome intro. The new route renders before the arena unmounts,
 * so "still open" counts as coming from the arena too.
 */
let arenaOpen = false;
let leftArenaAt = 0;
const RETURN_WINDOW_MS = 2000;

export const markArenaEntered = () => { arenaOpen = true; };
export const markArenaLeft = () => { arenaOpen = false; leftArenaAt = Date.now(); };

/** True when the current visit to Agentes Octo comes straight from the arena. */
export const consumeArenaReturn = () => arenaOpen || Date.now() - leftArenaAt < RETURN_WINDOW_MS;
