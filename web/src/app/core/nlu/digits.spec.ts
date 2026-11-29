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
  it('sound-alike words Chrome writes for digits', () => {
    expect(parseDigits('for ate to nine one tree')).toBe('482913');      // en-IN mishearings
    expect(parseDigits('चार आठ दो नो एक तीन')).toBe('482913');            // नो for नौ
    expect(parseDigits('साथ छह पांच')).toBe('765');                       // साथ for सात
    expect(parseDigits('चार आठ दोन नऊ एक तीन')).toBe('482913');           // Marathi
    expect(parseDigits('ચાર આઠ બે નવ એક ત્રણ')).toBe('482913');
  });

  it('otpFrom needs exactly 6 digits', () => {
    expect(otpFrom('char aath do nau ek teen')).toBe('482913');
    expect(otpFrom('char aath do')).toBeNull();
  });
});
