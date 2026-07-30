import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { FactionSelectScene } from './scenes/FactionSelectScene';
import { GameScene } from './scenes/GameScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'app',
  width: window.innerWidth,
  height: window.innerHeight,
  pixelArt: true,
  backgroundColor: '#1a1a1a',
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false
    }
  },
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.NO_CENTER
  },
  dom: {
    createContainer: true
  },
  scene: [BootScene, FactionSelectScene, GameScene]
};

const game = new Phaser.Game(config);

function pinCanvasSize() {
  const canvas = game.canvas as HTMLCanvasElement | undefined;
  if (!canvas) return;
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
}

game.events.once(Phaser.Core.Events.READY, pinCanvasSize);
window.addEventListener('resize', pinCanvasSize);
