// Approximate trigonometry for cosmetic rendering only. Never import from simulation modules.
const TABLE_SIZE = 1024;
const TABLE_MASK = TABLE_SIZE - 1;
const INDEX_SCALE = TABLE_SIZE / (Math.PI * 2);
const sinTable = new Float32Array(TABLE_SIZE);
const cosTable = new Float32Array(TABLE_SIZE);

for (let i = 0; i < TABLE_SIZE; i++) {
  const angle = (i / TABLE_SIZE) * Math.PI * 2;
  sinTable[i] = Math.sin(angle);
  cosTable[i] = Math.cos(angle);
}

function tableIndex(radians: number): number {
  // Bit masking wraps positive and negative angles because the table size is a power of two.
  return Math.floor(radians * INDEX_SCALE) & TABLE_MASK;
}

export function fastSin(radians: number): number {
  return sinTable[tableIndex(radians)] ?? 0;
}

export function fastCos(radians: number): number {
  return cosTable[tableIndex(radians)] ?? 1;
}
