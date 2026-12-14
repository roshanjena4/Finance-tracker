import { handleBackInOverlay, openOverlayCount, pushBackHandler } from './back-stack';

describe('back stack', () => {
  it('closes the top-most overlay first and reports when none is open', () => {
    const calls: string[] = [];
    const removeSheet = pushBackHandler(() => calls.push('sheet'));
    const removeDialog = pushBackHandler(() => calls.push('dialog'));
    expect(openOverlayCount()).toBe(2);

    expect(handleBackInOverlay()).toBe(true);
    expect(calls).toEqual(['dialog']);
    removeDialog();
    expect(handleBackInOverlay()).toBe(true);
    expect(calls).toEqual(['dialog', 'sheet']);
    removeSheet();
    expect(handleBackInOverlay()).toBe(false);
  });
});
