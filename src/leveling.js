// ============ XP, levels, perk draft on level-up ============
import { pickN } from './utils.js';

export const PERKS = [
  {
    id: 'damage', name: 'Heavy Rounds', icon: '🔥',
    desc: '+15% weapon damage',
    apply: (p) => { p.mods.damage *= 1.15; },
  },
  {
    id: 'firerate', name: 'Rapid Cycler', icon: '🌀',
    desc: '+12% fire rate',
    apply: (p) => { p.mods.fireRate *= 1.12; },
  },
  {
    id: 'maxhp', name: 'Reinforced Plating', icon: '🛡️',
    desc: '+25 max HP and heal 25',
    apply: (p) => { p.mods.maxHpBonus += 25; p.heal(25, true); },
  },
  {
    id: 'speed', name: 'Servo Legs', icon: '👟',
    desc: '+8% movement speed',
    apply: (p) => { p.mods.moveSpeed *= 1.08; },
  },
  {
    id: 'cdr', name: 'Overclock', icon: '⏱️',
    desc: '-12% ability cooldowns',
    apply: (p) => { p.mods.abilityCd *= 0.88; },
  },
  {
    id: 'dash', name: 'Phase Drive', icon: '💨',
    desc: '-20% dash cooldown',
    apply: (p) => { p.mods.dashCd *= 0.8; },
  },
  {
    id: 'scrap', name: 'Scavenger', icon: '🪙',
    desc: '+20% scrap from all sources',
    apply: (p) => { p.mods.scrapGain *= 1.2; },
  },
  {
    id: 'crit', name: 'Deadeye', icon: '🎯',
    desc: '+8% critical hit chance (crits deal double)',
    apply: (p) => { p.mods.critChance += 0.08; },
  },
  {
    id: 'turret', name: 'Targeting Uplink', icon: '📡',
    desc: '+20% turret & tesla damage',
    apply: (p) => { p.mods.turretDamage *= 1.2; },
  },
  {
    id: 'regen', name: 'Nanite Mesh', icon: '💚',
    desc: '+1.2 HP regenerated per second',
    apply: (p) => { p.mods.regen += 1.2; },
  },
  {
    id: 'xp', name: 'Neural Link', icon: '🧠',
    desc: '+15% XP gain',
    apply: (p) => { p.mods.xpGain *= 1.15; },
  },
  {
    id: 'lifesteal', name: 'Leech Rounds', icon: '🩸',
    desc: 'Heal 3% of weapon damage dealt',
    apply: (p) => { p.mods.lifesteal += 0.03; },
  },
];

export function xpNeeded(level) {
  return Math.round(55 * Math.pow(level, 1.35));
}

export class Leveling {
  constructor(game) {
    this.game = game;
    this.level = 1;
    this.xp = 0;
    this.pendingLevels = 0;
    this.taken = {}; // perk id -> count
  }

  get xpToNext() { return xpNeeded(this.level); }

  addXp(amount) {
    const g = this.game;
    amount = Math.round(amount * g.player.mods.xpGain);
    this.xp += amount;
    let leveled = false;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level++;
      this.pendingLevels++;
      leveled = true;
    }
    g.hud.refreshVitals();
    if (leveled) {
      g.audio.levelUp();
      g.effects.levelUpBurst(g.player.mesh.position);
      // weapon unlocks tied to level
      const unlocked = g.weapons.checkUnlocks(this.level);
      for (const w of unlocked) {
        g.effects.floatText(
          g.player.mesh.position.clone().setY(3.4),
          `${w.icon} ${w.name} UNLOCKED`, 'info', { rise: 60, dur: 1.6 });
      }
      g.hud.refreshHotbar();
      g.queuePerkChoice();
    }
  }

  // three random perks for the draft screen
  rollChoices() {
    return pickN(PERKS, 3);
  }

  takePerk(perk) {
    perk.apply(this.game.player);
    this.taken[perk.id] = (this.taken[perk.id] || 0) + 1;
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    this.game.hud.refreshVitals();
  }
}
