// Battle Royale stages. Shared by the server (judging) and the phones (display).
export const STAGES = [
  { name: "Volcano", title: "🌋 Meltdown", rule: "Lava rises: the winner loses 10 extra health.", cost: 10,
    boost: /fire|flame|lava|heat|magma|fl(y|ight)/i, hurt: /ice|frost|cold|cryo/i, fear: /heat|fire|flame/i },
  { name: "Frozen citadel", title: "❄️ Deep Freeze", rule: "Speed drops and stamina drains: winning costs at least 25 health.", minLoss: 25,
    boost: /ice|frost|cryo|cold|durab|armou?r|endur/i, hurt: /fire|flame|super.?speed/i, fear: /cold|ice|freez/i },
  { name: "Celestial ruins", title: "✨ Judgement of the Gods", rule: "Powers already used in this royale are spent. Basic fighting is always allowed. The winner gets 20 health back.", heal: 20, once: true,
    boost: /divine|holy|god|light|angel|celestial/i, hurt: /dark|demon|shadow|curse/i, fear: /holy|light|divine/i },
  { name: "Void realm", title: "🌀 Chaos Rift", rule: "Fighters are drawn at random.", random: true,
    boost: /space|cosmic|void|gravity|portal|teleport|spatial/i, hurt: /nature|plant|earth|soil/i, fear: /void|space|vacuum/i },
  { name: "Neon city", title: "🌃 Blackout", rule: "Your rival stays hidden until the fight. Tactics and stealth count for more.", hidden: true,
    boost: /tech|cyber|hack|stealth|gadget|tactic/i, hurt: /$^/, fear: /electr|emp|lightning/i }
];

// The stage changes each bout. The last fighter on each side always meets in the Void.
export function stageFor(r) {
  const left = (s) => r[s].filter((f) => !r.out.includes(f.id)).length;
  const index = r.host.length > 1 && left("host") === 1 && left("guest") === 1 ? 3 : ((r.bout || 1) - 1) % STAGES.length;
  return { ...STAGES[index], index };
}

// 1 = boosted, -1 = weakened, 0 = no effect, one entry per stage.
export function affinities(c) {
  const has = [c.role, c.description, c.universe, [].concat(c.abilities || []).join(" ")].join(" ");
  const weak = [].concat(c.weaknesses || []).join(" ");
  return STAGES.map((s) => (s.fear.test(weak) || s.hurt.test(has) ? -1 : s.boost.test(has) ? 1 : 0));
}
