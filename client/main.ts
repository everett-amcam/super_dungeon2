// Placeholder page. The playable 2D interface is phase 5 and the 3D scene is phase 6.
import { content } from '../data/index';

const app = document.querySelector('#app');
if (app) {
  const names = content.classes.map((c) => c.name).join(', ');
  app.textContent = `Superdungeon Reborn: no playable build yet. Data loaded for ${names}.`;
}
