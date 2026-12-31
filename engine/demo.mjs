// Plans de démo (générés une fois) pour les aperçus de la bibliothèque.
import fs from 'node:fs';
import path from 'node:path';
import { FFMPEG, PYTHON, ROOT, dirs } from './chemins.mjs';
import { run } from './rendu.mjs';

const SCENES = {
  'demo-a': { titre: 'titre-a.png', grad: 'c0=0x07070b:c1=0x261a52:c2=0xd2563a:c3=0x0d0d16:n=4:type=radial:speed=0.012' },
  'demo-b': { titre: 'titre-b.png', grad: 'c0=0xf3efe6:c1=0xa9cdc6:c2=0x2b4d5c:n=3:type=linear:speed=0.015' },
  'demo-c': { titre: 'titre-c.png', grad: 'c0=0x0a0f1c:c1=0x1f5f7a:c2=0xe6b450:c3=0x0a0a0a:n=4:type=spiral:speed=0.01' },
};

let pret = null;
export function demos() {
  if (pret) return pret;
  pret = (async () => {
    const logo = path.join(ROOT, 'assets', 'logo-demo.png');
    if (!fs.existsSync(path.join(dirs.demo, 'charte.png')) || !fs.existsSync(logo)) {
      await run(PYTHON, [path.join(ROOT, 'engine', 'demo.py'), dirs.demo, path.join(ROOT, 'assets')]);
    }
    const out = {};
    for (const [name, s] of Object.entries(SCENES)) {
      const f = path.join(dirs.demo, `${name}.mp4`);
      if (!fs.existsSync(f)) {
        await run(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `gradients=s=1080x1920:r=30:d=6:${s.grad}`,
          '-i', path.join(dirs.demo, s.titre), '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
          '-filter_complex', '[0:v]noise=c0s=5:c0f=t,vignette=PI/5[bg];[bg][1:v]overlay=0:0,format=yuv420p[v]',
          '-map', '[v]', '-map', '2:a', '-t', '6', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-c:a', 'aac', f]);
      }
      out[name] = f;
    }
    const charte = path.join(dirs.demo, 'demo-look.mp4');
    if (!fs.existsSync(charte)) {
      await run(FFMPEG, ['-y', '-v', 'error', '-loop', '1', '-t', '4', '-i', path.join(dirs.demo, 'charte.png'), '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
        '-filter_complex', "[0:v]scale=w='trunc(1080*(1+0.04*t/4)/2)*2':h='trunc(1920*(1+0.04*t/4)/2)*2':eval=frame,crop=1080:1920,fps=30,format=yuv420p[v]",
        '-map', '[v]', '-map', '1:a', '-t', '4', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-c:a', 'aac', charte]);
    }
    out['demo-look'] = charte;
    out.logo = logo;
    return out;
  })();
  pret.catch(() => { pret = null; });
  return pret;
}
