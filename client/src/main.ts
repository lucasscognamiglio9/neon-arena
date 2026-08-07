import Phaser from "phaser";
import { ArenaScene } from "./scenes/ArenaScene";

new Phaser.Game({
  type: Phaser.WEBGL,
  parent: "app",
  backgroundColor: "#05060a",
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: { antialias: true },
  scene: [ArenaScene],
});
