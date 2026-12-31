import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Fichiers de travail et rendus : jamais dans le dépôt. RACCORD_DATA permet de les mettre ailleurs.
export const DATA_DIR = process.env.RACCORD_DATA || path.join(os.homedir(), '.raccord-libre');
export const SFX_DIR = path.join(ROOT, 'assets', 'sfx');
export const LUTS_DIR = path.join(ROOT, 'assets', 'luts');
export const STYLES_DIR = path.join(ROOT, 'styles');

const nomSur = (nom, ext) => `${path.basename(String(nom), ext)}${ext}`;
/** Chemin d'une LUT par son nom (sans dossier ni extension). */
export const cheminLut = (nom) => path.join(LUTS_DIR, nomSur(nom, '.cube'));
/** Chemin d'un bruitage par son nom de fichier. */
export const cheminSfx = (nom) => path.join(SFX_DIR, path.basename(String(nom)));

export const dirs = {
  rendus: path.join(DATA_DIR, 'rendus'),
  travail: path.join(DATA_DIR, 'travail'),
  demo: path.join(DATA_DIR, 'demo'),
};
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });

const trouver = (...c) => c.filter(Boolean).find((f) => fs.existsSync(f));
export const FFMPEG = trouver(process.env.RACCORD_FFMPEG, '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg') || 'ffmpeg';
export const FFPROBE = trouver(process.env.RACCORD_FFPROBE, '/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe') || 'ffprobe';
export const PYTHON = trouver(process.env.RACCORD_PYTHON, path.join(ROOT, '.venv', 'bin', 'python3')) || 'python3';

export const FORMATS = {
  '9:16': [1080, 1920],
  '16:9': [1920, 1080],
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
};
