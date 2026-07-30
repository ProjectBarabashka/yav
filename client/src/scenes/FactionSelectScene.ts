import Phaser from 'phaser';
import { FACTION_LIST, FactionDef } from '../config/factions';

export class FactionSelectScene extends Phaser.Scene {
  constructor() {
    super('FactionSelectScene');
  }

  create() {
    const { width, height } = this.scale;

    this.add.text(width / 2, 60, 'ЯВЬ', {
      fontSize: '48px',
      color: '#f0e6d2',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    this.add.text(width / 2, 105, 'Выбери фракцию', {
      fontSize: '18px',
      color: '#aaaaaa'
    }).setOrigin(0.5);

    const cardWidth = 240;
    const gap = 30;
    const totalWidth = cardWidth * FACTION_LIST.length + gap * (FACTION_LIST.length - 1);
    const startX = width / 2 - totalWidth / 2 + cardWidth / 2;

    FACTION_LIST.forEach((faction, i) => {
      this.createFactionCard(faction, startX + i * (cardWidth + gap), height / 2 + 20, cardWidth);
    });
  }

  private createFactionCard(faction: FactionDef, x: number, y: number, w: number) {
    const h = 300;
    const container = this.add.container(x, y);

    const bg = this.add.rectangle(0, 0, w, h, faction.accent, 0.15)
      .setStrokeStyle(2, faction.color)
      .setInteractive({ useHandCursor: true });

    const swatch = this.add.circle(0, -90, 36, faction.color);

    const title = this.add.text(0, -30, faction.title, {
      fontSize: '20px',
      color: '#ffffff',
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: w - 20 }
    }).setOrigin(0.5);

    const className = this.add.text(0, 10, faction.className, {
      fontSize: '16px',
      color: '#f0d878'
    }).setOrigin(0.5);

    const tagline = this.add.text(0, 45, faction.tagline, {
      fontSize: '12px',
      color: '#bbbbbb',
      align: 'center',
      wordWrap: { width: w - 40 }
    }).setOrigin(0.5);

    const button = this.add.text(0, 110, 'В путь →', {
      fontSize: '16px',
      color: '#0a0a0a',
      backgroundColor: '#f0e6d2',
      padding: { x: 16, y: 8 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    container.add([bg, swatch, title, className, tagline, button]);

    const activate = () => this.selectFaction(faction);
    bg.on('pointerdown', activate);
    button.on('pointerdown', activate);
    bg.on('pointerover', () => bg.setFillStyle(faction.accent, 0.3));
    bg.on('pointerout', () => bg.setFillStyle(faction.accent, 0.15));
  }

  private selectFaction(faction: FactionDef) {
    this.scene.start('GameScene', { faction: faction.id });
  }
}
