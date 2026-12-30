/**
 * Elo rating engine (server-side only). Initial rating 1000, K-factor 32.
 * Pure functions so they can be unit-tested without Firestore.
 */

export const INITIAL_RATING = 1000;
export const K_FACTOR = 32;

export function expectedScore(ratingA, ratingB) {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

/**
 * @param {number} ra current rating of player A
 * @param {number} rb current rating of player B
 * @param {number} scoreA result for player A: 1 win, 0 loss, 0.5 draw
 * @returns {{deltaA:number, deltaB:number, nextA:number, nextB:number}}
 */
export function computeElo(ra, rb, scoreA, k = K_FACTOR) {
  const eA = expectedScore(ra, rb);
  const eB = 1 - eA;
  const deltaA = Math.round(k * (scoreA - eA));
  const deltaB = Math.round(k * ((1 - scoreA) - eB));
  return {
    deltaA,
    deltaB,
    nextA: ra + deltaA,
    nextB: rb + deltaB,
  };
}
