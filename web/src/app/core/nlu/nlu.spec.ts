import { confirmReply, detectIntent, detectLanguageName, docTypeFrom, guessLanguage, isNo, isStop, isYes, normalize, paymentFrom, isGreeting } from './nlu';

describe('nlu', () => {
  it('normalizes digits, punctuation, nukta and case', () => {
    expect(normalize('  Plot ३९४२१०, ૩૯૪૨૧૦!  ')).toBe('plot 394210 394210');
    expect(normalize('अंग्रेज़ी।')).toBe('अंग्रेजी');
  });

  describe('detectIntent', () => {
    it.each([
      'mera address change karna hai',
      'mujhe address badalna hai',
      'Mujhe Aadhaar mein pata badalna hai',
      'मुझे आधार में पता बदलना है',
      'मुझे एड्रेस बदलवाना है',
      'સરનામું બદલવું છે',
      'મારે આધારમાં એડ્રેસ બદલવું છે',
      'मला पत्ता बदलायचा आहे',
    ])('address change: %s', text => expect(detectIntent(text)).toBe('address_change'));

    it.each(['mera status batao', 'पर्ची की स्थिति देखनी है', 'મારી રસીદની સ્થિતિ'])('status: %s', text =>
      expect(detectIntent(text)).toBe('status'));

    it('ignores unrelated speech', () => {
      expect(detectIntent('namaste kaise ho')).toBeNull();
      expect(detectIntent('')).toBeNull();
    });
  });

  it('detects language names in any script', () => {
    expect(detectLanguageName('हिंदी')).toBe('hi-IN');
    expect(detectLanguageName('Hindi mein boliye')).toBe('hi-IN');
    expect(detectLanguageName('હિન્દી')).toBe('hi-IN');
    expect(detectLanguageName('ગુજરાતી')).toBe('gu-IN');
    expect(detectLanguageName('English please')).toBe('en-IN');
    expect(detectLanguageName('अंग्रेज़ी')).toBe('en-IN');
    expect(detectLanguageName('मराठी')).toBe('mr-IN');
    expect(detectLanguageName('address badalna hai')).toBeNull();
  });

  describe('guessLanguage (any script)', () => {
    it.each([
      ['મુજે એડ્રેસ બદલના હૈ', 'hi-IN'],          // real: Hindi heard by the Gujarati recogniser
      ['એડ્રેસ બદલના હૈ', 'hi-IN'],
      ['मुझे आधार में पता बदलना है', 'hi-IN'],
      ['mujhe address badalna hai', 'hi-IN'],
      ['mera address change karna hai', 'hi-IN'],
      ['મારે સરનામું બદલવું છે', 'gu-IN'],
      ['मारे एड्रेस बदलवुं छे', 'gu-IN'],         // Gujarati heard by the Hindi recogniser
      ['मला पत्ता बदलायचा आहे', 'mr-IN'],
      ['I want to change my address', 'en-IN'],
      ['આઈ વોન્ટ ટુ ચેન્જ માય એડ્રેસ', 'en-IN'],
    ])('%s → %s', (text, lang) => expect(guessLanguage(text)).toBe(lang));

    it('is unsure without grammar words', () => {
      expect(guessLanguage('એડ્રેસ')).toBeNull();
      expect(guessLanguage('address')).toBeNull();
    });
  });

  it('recognises stop words', () => {
    for (const t of ['ruko', 'रुकिए', 'रुको', 'stop', 'band karo', 'બંધ કરો', 'થોભો', 'थांबा']) expect(isStop(t)).toBe(true);
    expect(isStop('address badalna hai')).toBe(false);
  });

  it('maps documents and payment', () => {
    expect(docTypeFrom('bijli ka bill')).toBe('electricityBill');
    expect(docTypeFrom('લાઇટ બિલ')).toBe('electricityBill');
    expect(docTypeFrom('मतदाता कार्ड')).toBe('voterId');
    expect(docTypeFrom('राशन कार्ड')).toBe('rationCard');
    expect(docTypeFrom('kiraya karar')).toBe('rentAgreement');
    expect(paymentFrom('नकद')).toBe('cash');
    expect(paymentFrom('gpay se')).toBe('upi');
    expect(paymentFrom('cash baad mein dunga')).toBe('later');
  });

  it('confirm replies', () => {
    for (const t of ['ठीक है', 'हाँ', 'aage', 'ok', 'બરાબર', 'आगे चलो', 'theek hai', 'हो', 'ठीक आहे', 'पुढे']) expect(confirmReply(t)).toBe('yes');
    expect(confirmReply('पत्ता बदलायचा आहे')).toBe('change');
    for (const t of ['बदलना है', 'nahi', 'galat hai', 'બદલવું છે']) expect(confirmReply(t)).toBe('change');
    expect(confirmReply('plot 41 shanti nagar pandesara surat')).toEqual({ correction: 'plot 41 shanti nagar pandesara surat' });
    expect(confirmReply('ठीक है प्लॉट 41')).toEqual({ correction: 'ठीक है प्लॉट 41' });
  });

  it('yes / no', () => {
    expect(isYes('हाँ ठीक है')).toBe(true);
    expect(isYes('હા')).toBe(true);
    expect(isNo('नहीं')).toBe(true);
    expect(isYes('nahi')).toBe(false);
  });
});

describe('isGreeting', () => {
  it.each(['namaste', 'नमस्ते जी', 'Hello Sahayak', 'hi', 'નમસ્તે', 'કેમ છો', 'जय श्री कृष्ण', 'राम राम', 'नमस्कार', 'good morning', 'kaise ho aap'])(
    '"%s" is a greeting', t => expect(isGreeting(t)).toBe(true));
  it.each(['mujhe address badalna hai', 'पता बदलना है', 'status dekhna hai', 'हिंदी', 'yahi'])(
    '"%s" is not a greeting', t => expect(isGreeting(t)).toBe(false));
});
