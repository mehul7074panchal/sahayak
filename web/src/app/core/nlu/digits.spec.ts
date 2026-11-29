import { otpFrom, parseDigits } from './digits';

describe('digits', () => {
  it('Hinglish number words', () => expect(parseDigits('char aath do nau ek teen')).toBe('482913'));
  it('Hindi words', () => expect(parseDigits('चार आठ दो नौ एक तीन')).toBe('482913'));
  it('Gujarati words', () => expect(parseDigits('ચાર આઠ બે નવ એક ત્રણ')).toBe('482913'));
  it('English words', () => expect(parseDigits('four eight two nine one three')).toBe('482913'));
  it('ASCII, Devanagari and Gujarati numerals', () => {
    expect(parseDigits('48 29 13')).toBe('482913');
    expect(parseDigits('४८२९१३')).toBe('482913');
    expect(parseDigits('૪૮૨૯૧૩')).toBe('482913');
  });
  it('mixed and "double"', () => {
    expect(parseDigits('mera OTP hai 4 aath do नौ 1 ત્રણ')).toBe('482913');
    expect(parseDigits('double five triple zero ek')).toBe('550001');
  });
  it('otpFrom needs exactly 6 digits', () => {
    expect(otpFrom('char aath do nau ek teen')).toBe('482913');
    expect(otpFrom('char aath do')).toBeNull();
  });
});
