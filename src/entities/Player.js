import * as THREE from 'three';
import playerData from '../data/player.json';
import { SCENARIO_DATA } from '../core/Scenario.js';
import config from '../data/config.json';
import { reloadPhases } from '../render/BlockyCharacter.js';
import { resolveCircleVsGrid } from '../systems/Physics.js';
import { weaponGeometry, WEAPON_SPECS, WEAPON_MATERIAL_OPTIONS } from '../render/WeaponModels.js';
import { PlayerRig } from '../render/gfx/PlayerRig.js';

const interactions = SCENARIO_DATA.interactions;

const MEDKIT = interactions._medkit;
const STRIDE = config.fx.player.stride;
const RELOAD = config.fx.player.reload;

export class Player {
  constructor(game) {
    this.game = game;
    this.data = playerData;
    this.radius = playerData.radius;
    // Raíz lógica (posición y giro); el cuerpo lo dibuja PlayerRig con su esqueleto.
    this.mesh = new THREE.Group();
    this.muzzle = new THREE.Object3D();
    // Arma visible: una malla en las manos cuya geometría cambia con el arma equipada.
    this.weaponGeos = new Map();
    this.weaponMesh = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial(WEAPON_MATERIAL_OPTIONS));
    this.weaponMesh.material.userData.fx = { pbr: true, grime: 0, foot: 0, wet: 0.5 };
    this.weaponMesh.castShadow = true;
    this.weaponMesh.matrixAutoUpdate = false;
    this.weaponMesh.add(this.muzzle);
    this.mesh.add(this.weaponMesh);
    this.rig = new PlayerRig(game, this);
    this.setWeapon(playerData.startWeapon);
    game.bus.on('weapon:switched', ({ id }) => this.setWeapon(id));
    game.scene.add(this.mesh);

    this.position = this.mesh.position; // x,z lógicos; y=0
    this.velocity = new THREE.Vector3();
    this.push = { x: 0, z: 0 };    // empujón residual (golpe de un tanque o del jefe)
    this.facing = 0;               // ángulo en Y (0 = mirando a +Z)
    this.aimDir = new THREE.Vector3(0, 0, 1);
    this.walkPhase = 0;
    this.stride = STRIDE.base;
    this.reset();
  }

  reset() {
    const { grid } = this.game;
    const s = grid.playerStart;
    this.position.set(grid.centerX(s.i), 0, grid.centerZ(s.j));
    this.hp = this.data.maxHp;
    this.maxHp = this.data.maxHp;
    this.stamina = this.data.maxStamina;
    this.staminaDelay = 0;
    this.staminaDrainMul = 1; // vestuarios reformados (despacho del jefe)
    this.sprintLocked = false;
    this.hurtTimer = 0;
    this.medkits = 1;
    this.armor = 0;        // chaleco antibalas
    this.armorMax = 0;
    this.armorAbsorb = 0;  // fracción del daño que absorbe
    this.medkitTimer = 0;
    this.buffs = {}; // nombre → { value, timer }
    this.alive = true;
    this.mesh.rotation.set(0, 0, 0);
    this.deathTime = 0;
    this.velocity.set(0, 0, 0);
    this.push.x = this.push.z = 0;
  }

  /** Empuja al jugador `distance` metros en la dirección (dx, dz) normalizada. */
  knockback(dx, dz, distance) {
    if (!this.alive || this.game.debug.flags.godMode) return;
    const v = distance * this.data.pushDecay;
    this.push.x += dx * v;
    this.push.z += dz * v;
  }

  heal(amount) {
    if (!this.alive) return;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    if (this.hp > before) this.game.floating?.spawn(`+${Math.round(this.hp - before)}`, this.position.x, 2.1, this.position.z, 'heal');
  }

  addBuff(name, value, seconds) {
    this.buffs[name] = { value, timer: seconds };
  }

  buff(name, fallback = 1) {
    const b = this.buffs[name];
    return b && b.timer > 0 ? b.value : fallback;
  }

  damage(amount) {
    if (!this.alive || this.game.debug.flags.godMode) return;
    amount *= this.game.despacho?.damageTakenMul() ?? 1;
    // El chaleco absorbe parte del daño hasta agotarse.
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, amount * this.armorAbsorb);
      this.armor -= absorbed;
      amount -= absorbed;
      if (this.armor <= 0) this.game.hud?.toast('🦺 Tu chaleco está destrozado', 3);
    }
    this.hp = Math.max(0, this.hp - amount);
    this.hurtTimer = this.data.hurtFlashTime;
    this.game.bus.emit('player:hurt', { amount, hp: this.hp });
    this.game.effects.shake(this.data.hurtShake);
    if (this.hp <= 0) {
      this.alive = false;
      this.game.bus.emit('player:died');
    }
  }

  update(dt) {
    const { input } = this.game;
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (!this.alive) {
      this.deathTime += dt; // la caída la anima PlayerRig
      return;
    }

    for (const k in this.buffs) this.buffs[k].timer -= dt;

    // Botiquín (Q): curación tras un breve uso; se puede caminar mientras.
    if (this.medkitTimer > 0) {
      this.medkitTimer -= dt;
      // Si mientras tanto se ha llenado la vida (fuente, vending…), no se gasta.
      if (this.medkitTimer <= 0 && this.hp < this.maxHp) {
        this.medkits--;
        this.heal(MEDKIT.heal);
      }
    } else if (input.consume('medkit')) {
      if (this.medkits > 0 && this.hp < this.maxHp) {
        this.medkitTimer = MEDKIT.useTime;
        this.game.bus.emit('medkit:use');
      }
    }

    const moving = input.move.x !== 0 || input.move.y !== 0;
    // Al agotarse, no se puede volver a esprintar hasta recuperar un mínimo (evita parpadeos).
    if (this.stamina <= 0) this.sprintLocked = true;
    else if (this.stamina >= this.data.sprintMinStamina) this.sprintLocked = false;
    const wantsSprint = input.isHeld('sprint') && moving && !this.sprintLocked;
    const speed = (wantsSprint ? this.data.sprintSpeed : this.data.speed) *
      (this.medkitTimer > 0 ? MEDKIT.moveMul : 1) * this.buff('speed');
    this.velocity.set(input.move.x * speed, 0, input.move.y * speed);
    const x0 = this.position.x, z0 = this.position.z;
    // Movimiento en subpasos cortos: un empujón fuerte no atraviesa vallas ni rejas finas.
    const mx = (this.velocity.x + this.push.x) * dt, mz = (this.velocity.z + this.push.z) * dt;
    const sub = Math.max(1, Math.ceil(Math.hypot(mx, mz) / (this.radius * this.data.maxStepFraction)));
    for (let k = 0; k < sub; k++) {
      this.position.x += mx / sub;
      this.position.z += mz / sub;
      resolveCircleVsGrid(this.position, this.radius, this.game.grid);
    }
    const decay = Math.exp(-this.data.pushDecay * dt);
    this.push.x *= decay; this.push.z *= decay;
    // Solo gasta resistencia si realmente avanza (no al empujar contra un muro).
    const moved = Math.hypot(this.position.x - x0, this.position.z - z0);
    if (wantsSprint && moved > speed * dt * 0.3) {
      this.stamina = Math.max(0, this.stamina - this.data.staminaDrain * this.staminaDrainMul * dt);
      this.staminaDelay = this.data.staminaRegenDelay;
    } else if (this.staminaDelay > 0) {
      this.staminaDelay -= dt;
    } else {
      this.stamina = Math.min(this.data.maxStamina, this.stamina + this.data.staminaRegen * this.buff('staminaRegen') * dt);
    }

    // Orientación hacia el punto de apuntado.
    const aim = this.game.aimPoint;
    const dx = aim.x - this.position.x, dz = aim.z - this.position.z;
    if (dx * dx + dz * dz > 0.04) {
      this.facing = Math.atan2(dx, dz);
      this.aimDir.set(dx, 0, dz).normalize();
    }
    // La fase avanza con los metros andados (2π = una zancada completa, dos pasos).
    if (moving && moved > 1e-5) { const v = Math.max(0.1, this.velocity.length()), fwd = (this.velocity.x * Math.sin(this.facing) + this.velocity.z * Math.cos(this.facing)) / v; const want = (STRIDE.base + STRIDE.perSpeed * (moved / dt)) * (1 - STRIDE.backCut * (1 - fwd) * 0.5); this.stride += (want - this.stride) * Math.min(1, dt * STRIDE.blend); this.walkPhase += moved * 2 * Math.PI / this.stride; }
  }

  /** Cambia el arma que se ve en la mano y su punto de disparo. */
  setWeapon(id) {
    const key = this.closeUp ? `${id}-cerca` : id;
    if (!this.weaponGeos.has(key)) this.weaponGeos.set(key, weaponGeometry(id, this.closeUp));
    this.weaponMesh.geometry = this.weaponGeos.get(key);
    const spec = WEAPON_SPECS[id];
    this.muzzle.position.fromArray(spec.muzzle);
    this.weaponId = id;
    this.rig.setWeapon(id, spec);
  }

  /** Primera persona: el arma se ve a un palmo, con más detalle. */
  setCloseUp(on) {
    this.closeUp = on;
    if (this.weaponId) this.weaponMesh.geometry = (this.setWeapon(this.weaponId), this.weaponMesh.geometry);
  }

  /** Animación y aspecto; se llama una vez por frame de render. */
  render() {
    const W = this.game.weapons, wp = W?.weapon;
    let ph = null;
    if (this.alive && wp && wp.reloading > 0 && !wp.data.melee) ph = reloadPhases(this.rig.ph, 1 - wp.reloading / (wp.reloadTotal || wp.stats.reloadTime), RELOAD);
    this.rig.render(ph);
  }

  getMuzzleWorld(out) {
    this.mesh.updateMatrixWorld(true);
    return this.muzzle.getWorldPosition(out);
  }
}
