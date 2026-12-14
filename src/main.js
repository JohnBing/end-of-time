import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/cormorant-garamond/latin-400-italic.css';
import './cjk-fonts.css';
import './style.css';
import { Universe } from './universe.js';
import { CosmicAudio } from './audio.js';

const $ = selector => document.querySelector(selector);
const audio = new CosmicAudio();
let universe, paused = false, storedSpeed = 1, immersed = false, toastTimeout, pointerStart;
const epochs = [
  { name: '余烬纪元 · THE EMBER AGE', poem: '当最后一颗恒星熄灭，<br>时间，是否还记得流淌的方向？', exponent: '100', status: '时间正在消逝' },
  { name: '逆流纪元 · THE REWIND', poem: '让碎裂的光，回到星辰。<br>让未说出的告别，退回相遇之前。', exponent: '64', status: '记忆正在回溯' },
  { name: '新生纪元 · THE REBIRTH', poem: '终点，是宇宙写下的留白。<br>而你，是下一次黎明的起笔。', exponent: '00', status: '万物即将重生' },
];

function notify(message) {
  $('#toast').textContent = message; $('#toast').classList.add('visible');
  clearTimeout(toastTimeout); toastTimeout = setTimeout(() => $('#toast').classList.remove('visible'), 2800);
}

function updateFlow() {
  const speed = Number($('#time-speed').value);
  universe.flow = paused ? 0 : speed;
  const effective = universe.flow;
  $('#speed-output').value = `${effective > 0 ? '+' : ''}${effective.toFixed(2)} ×`;
  $('#play-toggle').setAttribute('aria-pressed', String(paused));
  $('#play-toggle').setAttribute('aria-label', paused ? '继续时间' : '暂停时间');
  $('#play-toggle svg').innerHTML = paused ? '<path d="M5 3l10 6-10 6z"/>' : '<path d="M5 3v12M13 3v12"/>';
  $('#status-note').textContent = effective === 0 ? '这一刻，成为永恒' : effective < 0 ? '时间正在倒流' : epochs[universe.epoch].status;
}

function togglePause() {
  paused = !paused;
  if (!paused && Number($('#time-speed').value) === 0) $('#time-speed').value = storedSpeed;
  updateFlow(); notify(paused ? '时间已冻结，宇宙为你停留。' : '时间重新开始流淌。');
}

function reverse() {
  const current = Number($('#time-speed').value);
  $('#time-speed').value = current === 0 ? -storedSpeed : -current;
  paused = false; updateFlow(); notify(universe.flow < 0 ? '时间倒流，重逢那些消逝的光。' : '回到时间前行的方向。');
}

function setImmersive(value) {
  immersed = value; document.body.classList.toggle('immersed', value);
  $('#interface').inert = value;
  universe.immersed = value; universe.resize();
  if (value) $('#exit-immersive').focus(); else $('#immersive').focus();
}

function onEpoch(index, accent) {
  document.documentElement.style.setProperty('--accent', accent);
  document.querySelectorAll('.epoch').forEach((button, i) => { button.classList.toggle('active', i === index); button.setAttribute('aria-pressed', String(i === index)); });
  $('#chapter-index').textContent = `0${index + 1} / 03`; $('#chapter-name').textContent = epochs[index].name;
  $('#poem').innerHTML = epochs[index].poem;
  $('.time-readout sup').textContent = epochs[index].exponent;
  $('#time-speed').value = index === 1 ? -1 : 1; paused = false;
  updateFlow();
}

function onJourney(active) {
  $('#journey').disabled = active;
  document.querySelectorAll('.epoch').forEach(button => { button.disabled = active; });
  $('#transition-veil').classList.toggle('visible', active);
  if (active) { audio.pulse(); notify('正在穿越奇点，请稍候…'); }
  else { notify(`已抵达：${epochs[universe.epoch].name.split(' · ')[0]}`); }
}

function fail(error) {
  console.error(error); $('#loading').classList.add('loaded'); $('#fatal-error').hidden = false;
}

try {
  universe = new Universe($('#universe'), {
    onReady: () => { $('#loading').classList.add('loaded'); document.body.classList.add('ready'); },
    onEpoch, onJourney, onError: fail,
    onStats: stats => Object.assign($('#telemetry').dataset, stats),
    onInteract: () => { $('#scene-hint').style.opacity = '0.35'; },
    onPulse: () => { audio.pulse(); notify('引力波已释放。时空因你泛起涟漪。'); },
  });
  if (universe.reducedMotion) { paused = true; updateFlow(); }
} catch (error) { fail(error); }

if (universe) {
  $('#time-speed').addEventListener('input', () => {
    const speed = Number($('#time-speed').value);
    paused = speed === 0; if (speed !== 0) storedSpeed = Math.abs(speed); updateFlow();
  });
  $('#play-toggle').addEventListener('click', togglePause);
  $('#reverse').addEventListener('click', reverse);
  $('#journey').addEventListener('click', () => universe.journey());
  document.querySelectorAll('.epoch').forEach(button => button.addEventListener('click', () => {
    if (universe.warp) return;
    const index = Number(button.dataset.epoch); if (index === universe.epoch) return;
    universe.setEpoch(index);
    universe.pulse();
  }));
  $('#home').addEventListener('click', event => { event.preventDefault(); universe.resetView(); notify('观测视角已重置。'); });
  $('#universe').addEventListener('dblclick', () => { universe.resetView(); notify('观测视角已重置。'); });
  const pointers = new Set();
  $('#universe').addEventListener('pointerdown', event => {
    pointers.add(event.pointerId);
    if (pointers.size > 1) { pointerStart = null; return; }
    pointerStart = { x: event.clientX, y: event.clientY, time: performance.now() };
  });
  $('#universe').addEventListener('pointerup', event => {
    pointers.delete(event.pointerId);
    if (!pointerStart) return;
    if (Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) < 6 && performance.now() - pointerStart.time < 500) universe.pick(event.clientX, event.clientY);
    pointerStart = null;
  });
  $('#universe').addEventListener('pointercancel', event => { pointers.delete(event.pointerId); pointerStart = null; });
  $('#universe').addEventListener('webglcontextlost', event => {
    event.preventDefault(); universe.hidden = true; notify('画面连接暂时中断，正在恢复…');
  });
  $('#universe').addEventListener('webglcontextrestored', () => location.reload());
  $('#sound-toggle').addEventListener('click', async () => {
    try {
      const enabled = await audio.toggle(); $('#sound-toggle').setAttribute('aria-pressed', String(enabled));
      $('#sound-toggle').setAttribute('aria-label', enabled ? '关闭环境音' : '开启环境音');
      $('#sound-label').textContent = enabled ? '声音开启' : '声音关闭';
      notify(enabled ? '环境音已开启，建议佩戴耳机。' : '环境音已关闭。');
    } catch { notify('浏览器暂时无法播放声音，视觉体验不受影响。'); }
  });
  $('#quality-toggle').addEventListener('click', () => {
    universe.setQuality(!universe.lowQuality); $('#quality-label').textContent = universe.lowQuality ? '流畅' : '精致';
    notify(universe.lowQuality ? '已降低粒子密度与分辨率，优先保持流畅。' : '已开启精致画质。');
  });
  $('#immersive').addEventListener('click', () => setImmersive(!immersed));
  $('#exit-immersive').addEventListener('click', () => setImmersive(false));
  const dialog = $('#help-dialog');
  $('#help-toggle').addEventListener('click', () => { dialog.showModal(); $('#help-toggle').setAttribute('aria-expanded', 'true'); });
  $('#help-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => $('#help-toggle').setAttribute('aria-expanded', 'false'));
  dialog.addEventListener('click', event => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } });
  window.addEventListener('keydown', event => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || dialog.open) return;
    if (event.code === 'Escape') { if (immersed) setImmersive(false); return; }
    if (event.target.matches('input,textarea,select,[contenteditable]')) return;
    if (event.code === 'KeyH') { setImmersive(!immersed); return; }
    if (event.code === 'KeyR') { reverse(); return; }
    if (event.target.matches('button,a')) return;
    if (event.code === 'Space') { event.preventDefault(); togglePause(); }
  });
  document.addEventListener('visibilitychange', () => {
    universe.hidden = document.hidden;
    if (document.hidden) audio.suspend(); else { universe.lastFrame = performance.now(); audio.resume(); }
  });
  // Read-only diagnostics support repeatable smoke tests without changing the scene.
  window.__END_OF_TIME__ = Object.freeze({
    getState: () => ({ ready: document.body.classList.contains('ready'), epoch: universe.epoch, flow: universe.flow, time: universe.time, paused, immersed, quality: universe.lowQuality ? 'low' : 'high', particles: universe.lowQuality ? 20000 : 42000, pulses: universe.pulses.length, journey: Boolean(universe.warp), fps: universe.fps, frame: universe.tick, sound: audio.enabled, camera: universe.camera.position.toArray(), webgl: universe.renderer.capabilities.isWebGL2, drawCalls: universe.renderer.info.render.calls }),
  });
  if (import.meta.hot) import.meta.hot.dispose(() => { universe.dispose(); audio.dispose(); });
}
