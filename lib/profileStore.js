import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { assertSafeId, isSafeId } from './safeId.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PROFILES_DIR = path.join(DATA_DIR, 'profiles');
const FEEDBACK_DIR = path.join(DATA_DIR, 'feedback');

function ensureDirs(){
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(PROFILES_DIR)) fs.mkdirSync(PROFILES_DIR, { recursive: true });
  if (!fs.existsSync(FEEDBACK_DIR)) fs.mkdirSync(FEEDBACK_DIR, { recursive: true });
}

export function getProfile(userId){
  ensureDirs();
  if (!isSafeId(userId)) return null;
  const f = path.join(PROFILES_DIR, `${userId}.json`);
  if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f,'utf8')); } catch { return null }
}

export function saveProfile(userId, profile){
  ensureDirs();
  assertSafeId(userId, 'userId');
  const f = path.join(PROFILES_DIR, `${userId}.json`);
  fs.writeFileSync(f, JSON.stringify(profile, null, 2), 'utf8');
  return profile;
}

export function appendFeedback(feedback){
  ensureDirs();
  const id = Date.now().toString() + '-' + crypto.randomBytes(4).toString('hex');
  const f = path.join(FEEDBACK_DIR, `${id}.json`);
  fs.writeFileSync(f, JSON.stringify(feedback, null, 2), 'utf8');
  return f;
}

export default { getProfile, saveProfile, appendFeedback };
