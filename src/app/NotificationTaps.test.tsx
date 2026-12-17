import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSecurity } from './security/security-context';
import { SecurityProvider } from './security/SecurityProvider';
import { NotificationTaps } from './NotificationTaps';
import { createUnlockedSecurity, TEST_PIN } from '@/test-utils/security';

function UnlockButton() {
  const { service, refresh } = useSecurity();
  return (
    <button
      type="button"
      onClick={() => {
        void service.unlock(TEST_PIN).then(refresh);
      }}
    >
      Unlock
    </button>
  );
}

describe('notification taps', () => {
  it('opens the tapped screen straight away when the app is unlocked', async () => {
    const { service, platform } = await createUnlockedSecurity();
    const open = vi.fn();
    render(
      <SecurityProvider service={service} initialStatus={await service.status()}>
        <NotificationTaps open={open} />
      </SecurityProvider>,
    );
    act(() => {
      platform.notifications.tap('/cards/7');
    });
    expect(open).toHaveBeenCalledWith('/cards/7');
  });

  it('holds a tap made while locked and opens it only after the PIN', async () => {
    const { service, platform } = await createUnlockedSecurity();
    await service.lock();
    const open = vi.fn();
    render(
      <SecurityProvider service={service} initialStatus={await service.status()}>
        <NotificationTaps open={open} />
        <UnlockButton />
      </SecurityProvider>,
    );
    act(() => {
      platform.notifications.tap('/transactions/pending');
    });
    expect(open).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    await vi.waitFor(() => {
      expect(open).toHaveBeenCalledWith('/transactions/pending');
    });
    expect(open).toHaveBeenCalledTimes(1);
  });
});
