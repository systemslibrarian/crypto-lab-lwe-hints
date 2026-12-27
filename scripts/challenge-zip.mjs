// Builds public/challenge/lwe-hints-challenge.zip from the Python challenge files, so the
// "Download all" link on the lab page can never ship a stale copy of them.
// `node scripts/challenge-zip.mjs write` rewrites the zip; `check` fails when it differs.
// Output is deterministic: fixed timestamps, fixed order, DEFLATE via node:zlib.
import { URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';

const dir = new URL('../public/challenge/', import.meta.url);
const FILES = ['README.md', 'lwe_hints.py', 'reference.py', 'student.py', 'test_challenge.py'];
const FOLDER = 'lwe-hints-challenge/';
const OUT = new URL('lwe-hints-challenge.zip', dir);
// 2026-12-27 00:00:00 in MS-DOS date/time format.
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (12 << 5) | 27;

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function build() {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const name of FILES) {
    const data = readFileSync(new URL(name, dir));
    const packed = deflateRawSync(data, { level: 9 });
    const path = Buffer.from(FOLDER + name, 'utf8');
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(path.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, path, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // made by: unix
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(path.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38); // -rw-r--r--
    central.writeUInt32LE(offset, 42);
    centrals.push(central, path);

    offset += local.length + path.length + packed.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(FILES.length, 8);
  end.writeUInt16LE(FILES.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDir, end]);
}

const mode = process.argv[2];
const zip = build();
if (mode === 'write') {
  writeFileSync(OUT, zip);
  console.log(`wrote public/challenge/lwe-hints-challenge.zip (${zip.length} bytes, ${FILES.length} files)`);
} else if (mode === 'check') {
  if (!existsSync(OUT) || !readFileSync(OUT).equals(zip)) {
    console.error('public/challenge/lwe-hints-challenge.zip is stale: run `npm run challenge:zip`');
    process.exit(1);
  }
  console.log('challenge zip matches the Python files');
} else {
  console.error('usage: node scripts/challenge-zip.mjs write|check');
  process.exit(2);
}
