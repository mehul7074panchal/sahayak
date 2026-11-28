import { TestBed } from '@angular/core/testing';
import { KioskFacade } from './kiosk.facade';

describe('KioskFacade', () => {
  let facade: KioskFacade;
  beforeEach(() => {
    facade = TestBed.inject(KioskFacade);
    TestBed.tick();
  });

  it('captions every new prompt', () => {
    expect(facade.caption()?.text).toBe(facade.t('idle.title'));
    facade.start();
    TestBed.tick();
    expect(facade.caption()).toMatchObject({ who: 'sahayak', text: facade.t('greet.hello') });
  });

  it('stop shows the user caption and the avatar goes quiet', () => {
    facade.setVoice('listening');
    facade.stop();
    expect(facade.stopped()).toBe(true);
    expect(facade.avatarState()).toBe('idle');
    expect(facade.caption()).toMatchObject({ who: 'user', text: facade.t('keys.stop') });
  });

  it('continue closes the overlay and repeats the prompt', () => {
    facade.start();
    facade.stop();
    facade.continue();
    expect(facade.stopped()).toBe(false);
    expect(facade.step()).toBe('greet');
    expect(facade.caption()?.text).toBe(facade.t('greet.hello'));
  });

  it('restart returns to idle', () => {
    facade.start();
    facade.stop();
    facade.restart();
    expect(facade.step()).toBe('idle');
  });

  it('text follows the language; helper line hidden in English', () => {
    facade.setLanguage('hi-IN');
    expect(facade.t('keys.stop')).toBe('रुकिए');
    expect(facade.helperVisible()).toBe(true);
    facade.setLanguage('en-IN');
    expect(facade.helperVisible()).toBe(false);
  });

  it('mic starts the flow from idle', () => {
    facade.mic();
    expect(facade.step()).toBe('greet');
  });
});
