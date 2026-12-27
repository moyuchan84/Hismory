// 가계도 데이터 암호화/복호화 (Node 20+)
//   복호화: FAMILY_PW='비밀번호' node tools/crypt.mjs dec > family.json
//   암호화: FAMILY_PW='비밀번호' node tools/crypt.mjs enc < family.json
import { readFileSync, writeFileSync } from 'node:fs';
const FILE = new URL('../assets/data.enc.json', import.meta.url);
const ITER = 600000;
const { subtle } = globalThis.crypto;
const pw = process.env.FAMILY_PW;
if (!pw) throw new Error('FAMILY_PW 환경변수가 필요합니다');

const key = async (salt, iter, use) => subtle.deriveKey(
  { name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
  await subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']),
  { name: 'AES-GCM', length: 256 }, false, [use]);
const b64 = u => Buffer.from(u).toString('base64');
const un = s => Buffer.from(s, 'base64');

if (process.argv[2] === 'enc') {
  const plain = readFileSync(0);
  JSON.parse(plain);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await subtle.encrypt({ name: 'AES-GCM', iv }, await key(salt, ITER, 'encrypt'), plain);
  writeFileSync(FILE, JSON.stringify({ iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) }) + '\n');
} else if (process.argv[2] === 'dec') {
  const j = JSON.parse(readFileSync(FILE));
  const out = await subtle.decrypt({ name: 'AES-GCM', iv: un(j.iv) }, await key(un(j.salt), j.iter, 'decrypt'), un(j.data));
  process.stdout.write(Buffer.from(out));
} else {
  console.error('usage: node tools/crypt.mjs enc|dec');
  process.exit(1);
}
