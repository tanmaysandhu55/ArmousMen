import { build } from 'esbuild';
import fs from 'node:fs';

const result = await build({
  entryPoints: ['review/botDeathViewer.js'],
  bundle: true,
  minify: true,
  write: false,
  legalComments: 'inline',
});
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync(
  'out/BotDestruction.html',
  `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Iron Men | Bot destruction</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0a1020;color:#dae5f7;font:15px system-ui;display:grid;grid-template-rows:auto 1fr auto;height:100dvh}
header,footer{padding:16px 3vw;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
strong{letter-spacing:.12em;margin-right:auto}
button,select{font:inherit;color:inherit;border:1px solid #33435d;background:#182438;border-radius:8px;padding:8px 16px;cursor:pointer}
button.active{background:#ffbd58;color:#161b25;border-color:#ffbd58}
button:hover{border-color:white}#view{position:relative;min-height:240px}canvas{position:absolute;inset:0}
progress{width:100%;height:5px;accent-color:#ffc66a}#status{color:#81d6ff;white-space:pre;font:14px monospace;margin-right:auto}
</style>
<header><strong>IRON MEN &nbsp; / &nbsp; DESTRUCTION</strong>
<select id="type" aria-label="Enemy type">
<option value="scout">Vulture Drone</option>
<option value="interceptor" selected>Razor Wing</option>
<option value="gunship">Siege Gunship</option>
<option value="dreadnought">Dreadnought Carrier</option>
</select><button data-kind="laser" class="active">Laser</button><button data-kind="missile">Missile</button><button data-kind="punch">Punch</button></header>
<div id="view"></div><footer><progress id="progress" max="8"></progress><span id="status">Loading...</span><button id="audio">Sound off</button><button id="tier">High</button><button id="play">Pause</button><button id="replay">Replay</button></footer>
<script>${result.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></html>`,
);
