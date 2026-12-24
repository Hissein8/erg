import '@fontsource-variable/national-park';
import './style.css';
import { World } from './world.js';

const probe = document.createElement('canvas').getContext('webgl2');
if (!probe) document.querySelector('#fail').hidden = false;
else {
  const world = new World(document.querySelector('#world'));
  world.boot();
  if (import.meta.env.DEV) import('./dev.js').then((d) => d.attach(world));
}
