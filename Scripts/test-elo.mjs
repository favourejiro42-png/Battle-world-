// Unit tests for the pure Elo engine. Run: node scripts/test-elo.mjs
import { expectedScore, computeElo, INITIAL_RATING, K_FACTOR } from "../server/_lib/elo.js";

let failures = 0;
function assert(cond, msg) {
  if (cond) console.log("PASS:", msg);
  else { failures++; console.error("FAIL:", msg); }
}
const approx = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

assert(INITIAL_RATING === 1000, "initial rating is 1000");
assert(K_FACTOR === 32, "K-factor is 32");
assert(approx(expectedScore(1000, 1000), 0.5), "equal ratings give expected score 0.5");
assert(expectedScore(1200, 1000) > 0.5, "higher-rated player has >0.5 expected score");
assert(expectedScore(1000, 1200) < 0.5, "lower-rated player has <0.5 expected score");

const win = computeElo(1000, 1000, 1);
assert(win.nextA === 1016 && win.nextB === 984, "equal-rated win: +16 / -16");

const draw = computeElo(1000, 1000, 0.5);
assert(draw.nextA === 1000 && draw.nextB === 1000, "equal-rated draw: no rating change");

const upset = computeElo(1000, 1200, 1);
assert(upset.nextA === 1024 && upset.nextB === 1176, "lower-rated win: +24 / -24");

const favoredWin = computeElo(1200, 1000, 1);
assert(favoredWin.nextA === 1208 && favoredWin.nextB === 992, "higher-rated win: +8 / -8");

const loss = computeElo(1000, 1000, 0);
assert(loss.nextA === 984 && loss.nextB === 1016, "equal-rated loss: -16 / +16");

if (failures) { console.error(`\n${failures} test(s) failed.`); process.exit(1); }
console.log("\nAll Elo tests passed.");
