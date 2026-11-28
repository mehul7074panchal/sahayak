import { TestBed } from '@angular/core/testing';
import { CaptionsService } from './captions.service';

describe('CaptionsService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows, replaces and clears captions', () => {
    const c = TestBed.inject(CaptionsService);
    c.show('sahayak', 'one', 1000);
    expect(c.caption()?.text).toBe('one');
    c.show('user', 'two', 1000);
    expect(c.caption()?.text).toBe('two');
    expect(c.lastSahayak()).toBe('one');
    vi.advanceTimersByTime(999);
    expect(c.caption()?.text).toBe('two');
    vi.advanceTimersByTime(1);
    expect(c.caption()).toBeNull();
  });
});
