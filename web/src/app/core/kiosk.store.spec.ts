import { TestBed } from '@angular/core/testing';
import { KioskStore } from './kiosk.store';
import { STEP_IDS, progressOf, toApiStep } from './steps';

describe('KioskStore', () => {
  let store: KioskStore;
  beforeEach(() => { store = TestBed.inject(KioskStore); });

  it('starts idle in Gujarati with no progress header', () => {
    expect(store.step()).toBe('idle');
    expect(store.lang()).toBe('gu-IN');
    expect(store.progressIndex()).toBeNull();
    expect(store.promptKey()).toBe('idle.title');
  });

  it('maps steps to header chips (UI-SPEC §5)', () => {
    expect(STEP_IDS.map(s => [s, progressOf(s)])).toEqual([
      ['idle', null], ['greet', 0], ['aadhaar', 1], ['identity', 1], ['doc', 2], ['confirm', 2],
      ['payment', 3], ['cash', 3], ['upi', 3], ['submitting', 4], ['slip', 5], ['resume', null],
    ]);
  });

  it("reports 'submitting' to the API as 'slip'", () => {
    expect(toApiStep('submitting')).toBe('slip');
    expect(toApiStep('greet')).toBe('greeting');
  });

  it('stop / continue keeps the step; reset returns to idle', () => {
    store.start();
    store.setLanguage('hi-IN');
    store.stop();
    expect(store.stopped()).toBe(true);
    store.continue();
    expect(store.stopped()).toBe(false);
    expect(store.step()).toBe('greet');
    store.stop();
    store.reset();
    expect(store.step()).toBe('idle');
    expect(store.lang()).toBe('gu-IN');
    expect(store.stopped()).toBe(false);
  });

  it('prompt follows sub-state', () => {
    store.start();
    expect(store.promptKey()).toBe('greet.hello');
    store.hear('मुझे आधार में पता बदलना है');
    expect(store.promptKey()).toBe('greet.ok');
  });

  it('a payment-pending submit shows the pending slip prompt', () => {
    store.submitted({ requestNo: 'SHY-1', status: 'paymentPending', statusText: '', expectedDays: '7–10', nextStep: '', createdAt: '' });
    store.goTo('slip');
    expect(store.promptKey()).toBe('slip.pending');
  });

  it('is not listening while stopped', () => {
    store.setVoice('listening');
    expect(store.isListening()).toBe(true);
    store.stop();
    expect(store.isListening()).toBe(false);
  });
});
