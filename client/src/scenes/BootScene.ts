import Phaser from 'phaser';
import { THEMES } from '../config/maps';
import { FACTIONS, FactionId } from '../config/factions';

/**
 * BootScene генерирует временные текстуры прямо в рантайме,
 * чтобы прототип запускался без художественных ассетов.
 * Когда появятся спрайты/анимации от арт-команды — просто
 * заменить preload() на загрузку атласов, остальной код не трогать.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload() {
    (Object.keys(THEMES) as FactionId[]).forEach((faction) => {
      this.generateGroundTile(faction);
      this.generatePathTile(faction);
      this.generateDecor(faction);
      this.generatePlayer(`player_local_${faction}`, FACTIONS[faction].color, true);
      this.generatePlayer(`player_remote_${faction}`, FACTIONS[faction].color, false);
    });
    this.generatePortal();
    this.generateMob();
    this.generateVendor();
  }

  create() {
    this.scene.start('FactionSelectScene');
  }

  private generateGroundTile(faction: FactionId) {
    const c = THEMES[faction];
    const g = this.add.graphics();
    g.fillStyle(c.ground, 1);
    g.fillRect(0, 0, 32, 32);
    g.lineStyle(1, 0x000000, 0.15);
    g.strokeRect(0, 0, 32, 32);
    g.generateTexture(`tile_ground_${faction}`, 32, 32);
    g.destroy();
  }

  private generatePathTile(faction: FactionId) {
    const c = THEMES[faction];
    const g = this.add.graphics();
    g.fillStyle(c.path, 1);
    g.fillRect(0, 0, 32, 32);
    g.generateTexture(`tile_path_${faction}`, 32, 32);
    g.destroy();
  }

  private generateDecor(faction: FactionId) {
    const c = THEMES[faction];
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.25);
    g.fillEllipse(16, 34, 22, 8);
    g.fillStyle(0x4a3320, 1);
    g.fillRect(13, 20, 6, 14);
    g.fillStyle(c.decor, 1);
    g.fillCircle(16, 14, 15);
    g.generateTexture(`obj_decor_${faction}`, 32, 42);
    g.destroy();
  }

  private generatePortal() {
    const g = this.add.graphics();
    g.fillStyle(0x8e24aa, 0.35);
    g.fillCircle(24, 24, 24);
    g.lineStyle(3, 0xe1bee7, 0.9);
    g.strokeCircle(24, 24, 20);
    g.lineStyle(2, 0xffffff, 0.7);
    g.strokeCircle(24, 24, 12);
    g.generateTexture('portal', 48, 48);
    g.destroy();
  }

  private generateMob() {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(18, 32, 20, 7);
    g.fillStyle(0x4a1f1f, 1);
    g.fillRoundedRect(6, 12, 24, 20, 6);
    g.fillStyle(0xff5252, 1);
    g.fillCircle(12, 16, 3);
    g.fillCircle(24, 16, 3);
    g.generateTexture('mob_generic', 36, 40);
    g.destroy();
  }

  private generateVendor() {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(16, 30, 18, 6);
    g.fillStyle(0x4527a0, 1);
    g.fillRoundedRect(7, 11, 18, 19, 4);
    g.fillStyle(0xffe0b2, 1);
    g.fillCircle(16, 9, 6.5);
    g.fillStyle(0xffd700, 1);
    g.fillCircle(16, 20, 5);
    g.fillStyle(0x4527a0, 1);
    g.fillCircle(16, 20, 3);
    g.generateTexture('vendor_npc', 32, 36);
    g.destroy();
  }

  private generatePlayer(key: string, color: number, isLocal: boolean) {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(16, 28, 16, 6);
    g.fillStyle(color, 1);
    g.fillRoundedRect(8, 10, 16, 18, 4);
    if (isLocal) {
      g.lineStyle(2, 0xffffff, 0.8);
      g.strokeRoundedRect(8, 10, 16, 18, 4);
    }
    g.fillStyle(0xffe0b2, 1);
    g.fillCircle(16, 8, 6);
    g.generateTexture(key, 32, 32);
    g.destroy();
  }
}
