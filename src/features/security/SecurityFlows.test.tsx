import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SecurityProvider } from '@/app/security/SecurityProvider';
import type { SecurityService } from '@/services/security-service';
import { TEST_PIN, createTestSecurity } from '@/test-utils/security';
import { SecurityGate } from './SecurityGate';

async function renderGate(service: SecurityService) {
  render(
    <SecurityProvider service={service} initialStatus={await service.status()}>
      <SecurityGate>
        <p>App content</p>
      </SecurityGate>
    </SecurityProvider>,
  );
}

/** The PIN field opens the phone's number keyboard; tests type into it like a keyboard would. */
function pinInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[data-pin-input]');
  if (!input) throw new Error('No PIN field on screen');
  return input;
}

async function typePin(pin: string) {
  await userEvent.type(pinInput(), pin);
}

describe('security flows', () => {
  it('sets up a PIN, requires the recovery key to be saved, then opens the app', async () => {
    const { service } = await createTestSecurity();
    await renderGate(service);
    await userEvent.click(screen.getByRole('button', { name: 'Set up my PIN' }));

    await typePin('123456');
    expect(await screen.findByText(/Avoid a straight run of digits/)).toBeInTheDocument();
    await typePin(TEST_PIN);
    expect(await screen.findByText('Enter the same PIN again')).toBeInTheDocument();
    await typePin(TEST_PIN);

    const panel = await screen.findByRole('group', { name: /Recovery key:/ });
    const groups = (panel.getAttribute('aria-label') ?? '').replace('Recovery key: ', '').split(' ');
    expect(groups).toHaveLength(8);

    const saveButton = screen.getByRole('button', { name: 'I have saved it' });
    expect(saveButton).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: 'I have written down my recovery key' }));
    // A random group is asked for, by its number.
    const check = screen.getByLabelText(/Type group \d of 8, to check/);
    const asked = Number(
      /group (\d) of/.exec(
        check.getAttribute('aria-label') ??
          document.querySelector(`label[for="${check.id}"]`)?.textContent ??
          '',
      )?.[1],
    );
    expect(asked).toBeGreaterThanOrEqual(1);
    expect(asked).toBeLessThanOrEqual(8);
    await userEvent.type(check, 'ZZZZ');
    await userEvent.click(saveButton);
    expect(await screen.findByText(new RegExp(`does not match group ${String(asked)}`))).toBeInTheDocument();
    await userEvent.clear(check);
    await userEvent.type(check, groups[asked - 1] ?? '');
    await userEvent.click(saveButton);

    expect(await screen.findByText('App content')).toBeInTheDocument();
  });

  it('unlocks with the right PIN and explains a wrong one', async () => {
    const { service } = await createTestSecurity();
    await service.setUp(TEST_PIN);
    await service.confirmRecoveryKeySaved();
    await service.lock();
    await renderGate(service);

    await typePin('000001');
    expect(await screen.findByText('Wrong PIN. 4 attempts left before a wait.')).toBeInTheDocument();
    await typePin(TEST_PIN);
    expect(await screen.findByText('App content')).toBeInTheDocument();
  });

  it('shows the wait and disables the keypad after five wrong PINs', async () => {
    const { service } = await createTestSecurity();
    await service.setUp(TEST_PIN);
    await service.confirmRecoveryKeySaved();
    await service.lock();
    await renderGate(service);

    // Each wrong PIN is answered before the next is typed (waiting on the answer, not on "not busy",
    // which could pass before the check had even started).
    for (let left = 4; left >= 1; left -= 1) {
      await typePin('000001');
      expect(
        await screen.findByText(
          `Wrong PIN. ${String(left)} ${left === 1 ? 'attempt' : 'attempts'} left before a wait.`,
        ),
      ).toBeInTheDocument();
    }
    await typePin('000001');
    expect(await screen.findByText(/Too many attempts\. Try again in 0:(29|30)\./)).toBeInTheDocument();
    expect(pinInput()).toBeDisabled();
  });

  it('asks for the recovery key when the phone lost its key', async () => {
    const { service, platform } = await createTestSecurity();
    await service.setUp(TEST_PIN);
    await service.confirmRecoveryKeySaved();
    await service.lock();
    platform.keyStore.forget();
    await renderGate(service);
    expect(await screen.findByRole('heading', { name: 'Enter your recovery key' })).toBeInTheDocument();
  });
});
