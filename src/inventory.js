// ============ inventory: items, consumables, drag-to-reorder grid ============
import * as THREE from 'three';

export const ITEM_DEFS = {
  medkit: {
    id: 'medkit', name: 'Medkit', icon: '🩹', stack: 5,
    desc: 'Restores 50 HP. Quick-use with [F].',
    use(game) {
      const p = game.player;
      if (p.hp >= p.maxHpTotal) return false;
      p.heal(50);
      game.audio.pickup();
      return true;
    },
  },
  grenade: {
    id: 'grenade', name: 'Frag Grenade', icon: '🧨', stack: 8,
    desc: 'Throw at the cursor for 55 area damage. Quick-use with [G].',
    use(game) {
      const mw = game.input.mouseWorld;
      if (!mw) return false;
      const at = mw.clone();
      game.effects.shockwave(at, 1.2, 0xff9d5c, 0.45);
      game.schedule(0.45, () => {
        game.explode(at, 3.4, 55 * game.player.mods.damage, { source: 'player' });
      });
      game.audio.uiClick();
      return true;
    },
  },
  ammobox: {
    id: 'ammobox', name: 'Ammo Cache', icon: '📦', stack: 6,
    desc: 'Refills 35% ammo for all owned weapons.',
    use(game) {
      game.weapons.refillAll(0.35);
      game.audio.pickup();
      return true;
    },
  },
  battery: {
    id: 'battery', name: 'Charge Cell', icon: '🔋', stack: 4,
    desc: 'Instantly resets all ability cooldowns.',
    use(game) {
      let any = false;
      for (const s of game.abilities.slots) {
        if (s.cooldown > 0) { s.cooldown = 0; any = true; }
      }
      if (game.player.dashCooldown > 0) { game.player.dashCooldown = 0; any = true; }
      if (any) game.audio.abilityCast();
      return any;
    },
  },
  corefrag: {
    id: 'corefrag', name: 'Core Fragment', icon: '💠', stack: 3,
    desc: 'Repairs the base core by 200 HP.',
    use(game) {
      if (game.coreHp >= game.coreMaxHp) return false;
      game.healCore(200);
      game.audio.levelUp();
      return true;
    },
  },
};

export const SLOT_COUNT = 18;

export class Inventory {
  constructor(game) {
    this.game = game;
    this.slots = new Array(SLOT_COUNT).fill(null); // { id, count }
    // starter kit
    this.add('medkit', 2);
    this.add('grenade', 3);
  }

  count(itemId) {
    let n = 0;
    for (const s of this.slots) if (s && s.id === itemId) n += s.count;
    return n;
  }

  // returns count actually added
  add(itemId, count = 1) {
    const def = ITEM_DEFS[itemId];
    if (!def) return 0;
    let remaining = count;
    // top up existing stacks
    for (const s of this.slots) {
      if (remaining <= 0) break;
      if (s && s.id === itemId && s.count < def.stack) {
        const take = Math.min(def.stack - s.count, remaining);
        s.count += take;
        remaining -= take;
      }
    }
    // open new stacks
    for (let i = 0; i < this.slots.length && remaining > 0; i++) {
      if (!this.slots[i]) {
        const take = Math.min(def.stack, remaining);
        this.slots[i] = { id: itemId, count: take };
        remaining -= take;
      }
    }
    if (count - remaining > 0) this.game.hud?.refreshInventoryBadge();
    return count - remaining;
  }

  // consume one item of the given id from any stack; returns success
  consume(itemId) {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s && s.id === itemId) {
        s.count--;
        if (s.count <= 0) this.slots[i] = null;
        this.game.hud?.refreshInventoryBadge();
        return true;
      }
    }
    return false;
  }

  // use item sitting in a specific slot
  useSlot(i) {
    const s = this.slots[i];
    if (!s) return false;
    const def = ITEM_DEFS[s.id];
    if (!def.use) return false;
    const ok = def.use(this.game);
    if (ok) {
      s.count--;
      if (s.count <= 0) this.slots[i] = null;
      this.game.hud?.refreshInventoryBadge();
    } else {
      this.game.audio.error();
    }
    return ok;
  }

  // quick-use by item id (hotkeys F / G)
  quickUse(itemId) {
    for (let i = 0; i < this.slots.length; i++) {
      if (this.slots[i] && this.slots[i].id === itemId) return this.useSlot(i);
    }
    this.game.audio.error();
    return false;
  }

  move(from, to) {
    if (from === to || from < 0 || to < 0 || from >= SLOT_COUNT || to >= SLOT_COUNT) return;
    const a = this.slots[from];
    const b = this.slots[to];
    // merge stacks of the same item
    if (a && b && a.id === b.id) {
      const def = ITEM_DEFS[a.id];
      const take = Math.min(def.stack - b.count, a.count);
      b.count += take;
      a.count -= take;
      this.slots[from] = a.count > 0 ? a : null;
    } else {
      this.slots[from] = b;
      this.slots[to] = a;
    }
  }
}

// ---------- world pickups (dropped by enemies) ----------
const pickupGeos = {
  scrap: new THREE.BoxGeometry(0.34, 0.34, 0.34),
  xp: new THREE.OctahedronGeometry(0.26, 0),
  item: new THREE.BoxGeometry(0.55, 0.55, 0.55),
};

export class Pickup {
  // kind: 'scrap' | 'xp' | itemId
  constructor(game, pos, kind, amount = 1) {
    this.game = game;
    this.kind = kind;
    this.amount = amount;
    this.isItem = kind !== 'scrap' && kind !== 'xp';
    this.life = 25;
    this.dead = false;
    this.bobPhase = Math.random() * 10;

    let color, geo;
    if (kind === 'scrap') { color = 0xffcf5c; geo = pickupGeos.scrap; }
    else if (kind === 'xp') { color = 0xb98cff; geo = pickupGeos.xp; }
    else { color = 0x6de8ff; geo = pickupGeos.item; }

    this.mat = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 1.4, roughness: 0.4,
      transparent: this.isItem, opacity: this.isItem ? 0.35 : 1,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(pos.x, 0.5, pos.z);
    game.scene.add(this.mesh);

    if (this.isItem) {
      // floating icon label
      const def = ITEM_DEFS[kind];
      this.label = def ? def.icon : '❓';
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.font = '48px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.label, 32, 36);
      const tex = new THREE.CanvasTexture(canvas);
      const sprMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
      this.sprite = new THREE.Sprite(sprMat);
      this.sprite.scale.setScalar(1.0);
      this.sprite.position.y = 0.55;
      this.mesh.add(this.sprite);
      this._spriteTex = tex;
      this._spriteMat = sprMat;
    }

    // little pop on spawn
    this.vy = 5;
    this.mesh.position.y = 0.9;
  }

  update(dt) {
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    // expiring blink
    if (this.life < 4) this.mesh.visible = Math.sin(this.life * 10) > -0.5;

    const g = this.game;
    const p = this.mesh.position;
    this.bobPhase += dt * 3;
    this.mesh.rotation.y += dt * 2.4;

    // magnet toward the player for currency-type pickups
    const player = g.player;
    if (!player.dead) {
      const dx = player.mesh.position.x - p.x;
      const dz = player.mesh.position.z - p.z;
      const dsq = dx * dx + dz * dz;
      const magnetR = this.isItem ? 0 : 7;
      if (dsq < magnetR * magnetR) {
        const d = Math.sqrt(dsq) || 0.001;
        const pull = 14 * (1 - d / magnetR) + 4;
        p.x += (dx / d) * pull * dt;
        p.z += (dz / d) * pull * dt;
      }
      const collectR = this.isItem ? 1.1 : 0.9;
      if (dsq < collectR * collectR) {
        this.collect();
        return;
      }
    }
    p.y = 0.5 + Math.sin(this.bobPhase) * 0.15;
  }

  collect() {
    const g = this.game;
    this.dead = true;
    if (this.kind === 'scrap') {
      g.addScrap(this.amount);
      g.audio.scrapPickup();
    } else if (this.kind === 'xp') {
      g.leveling.addXp(this.amount);
      g.audio.pickup();
    } else {
      const added = g.inventory.add(this.kind, this.amount);
      if (added > 0) {
        const def = ITEM_DEFS[this.kind];
        g.effects.floatText(this.mesh.position, `${def.icon} ${def.name}`, 'info');
        g.audio.pickup();
      } else {
        // inventory full — leave it on the ground
        this.dead = false;
        this.life = Math.max(this.life, 5);
        return;
      }
    }
  }

  dispose() {
    this.game.scene.remove(this.mesh);
    this.mat.dispose();
    if (this._spriteTex) { this._spriteTex.dispose(); this._spriteMat.dispose(); }
  }
}

export function updatePickups(game, dt) {
  const arr = game.pickups;
  for (let i = arr.length - 1; i >= 0; i--) {
    const p = arr[i];
    p.update(dt);
    if (p.dead) {
      p.dispose();
      arr.splice(i, 1);
    }
  }
}
