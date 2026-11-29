import { encodeWav } from './wav';

describe('encodeWav', () => {
  it('writes a valid 16-bit mono 16 kHz WAV', async () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const blob = encodeWav(samples);
    expect(blob.type).toBe('audio/wav');
    const v = new DataView(await blob.arrayBuffer());
    const str = (o: number, n: number) => String.fromCharCode(...Array.from({ length: n }, (_, i) => v.getUint8(o + i)));
    expect(str(0, 4)).toBe('RIFF');
    expect(str(8, 4)).toBe('WAVE');
    expect(v.getUint16(22, true)).toBe(1);        // mono
    expect(v.getUint32(24, true)).toBe(16000);    // sample rate
    expect(v.getUint16(34, true)).toBe(16);       // bits
    expect(v.getUint32(40, true)).toBe(10);       // 5 samples × 2 bytes
    expect(v.getInt16(44 + 2, true)).toBe(16383); // 0.5
    expect(v.getInt16(44 + 8, true)).toBe(-32768);// -1
  });
});
