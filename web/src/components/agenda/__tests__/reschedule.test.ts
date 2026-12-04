import { describe, expect, it, vi } from 'vitest';
import { reschedule } from '../reschedule';

const deps = () => ({
  update: vi.fn().mockResolvedValue({}),
  onSuccess: vi.fn(),
  onError: vi.fn(),
  onSettled: vi.fn(),
});

const start = new Date(2027, 2, 1, 9);
const end = new Date(2027, 2, 1, 9, 50);

describe('reschedule', () => {
  it('saves the new time and refreshes', async () => {
    const d = deps();
    const revert = vi.fn();
    await reschedule({ id: 'a-1', start, end, revert }, d);
    expect(d.update).toHaveBeenCalledWith('a-1', start, end);
    expect(d.onSuccess).toHaveBeenCalled();
    expect(d.onSettled).toHaveBeenCalled();
    expect(revert).not.toHaveBeenCalled();
  });

  it('puts the event back and explains a refusal', async () => {
    const d = deps();
    d.update.mockRejectedValue({ response: { data: { message: 'Sem vaga neste horário' } } });
    const revert = vi.fn();
    await reschedule({ id: 'a-1', start, end, revert }, d);
    expect(revert).toHaveBeenCalledOnce();
    expect(d.onError).toHaveBeenCalledWith('Sem vaga neste horário');
    expect(d.onSettled).toHaveBeenCalled();
  });

  it('reverts each refused move even when moves overlap', async () => {
    const d = deps();
    let refuseFirst!: (reason: unknown) => void;
    d.update
      .mockImplementationOnce(() => new Promise((_, reject) => (refuseFirst = reject)))
      .mockResolvedValueOnce({});
    const revertA = vi.fn();
    const revertB = vi.fn();

    const first = reschedule({ id: 'a', start, end, revert: revertA }, d);
    await reschedule({ id: 'b', start, end, revert: revertB }, d);
    refuseFirst(new Error('409'));
    await first;

    expect(revertA).toHaveBeenCalledOnce();
    expect(revertB).not.toHaveBeenCalled();
  });

  it('reverts without calling the API when the event lost its times', async () => {
    const d = deps();
    const revert = vi.fn();
    await reschedule({ id: 'a', start: null, end, revert }, d);
    expect(revert).toHaveBeenCalled();
    expect(d.update).not.toHaveBeenCalled();
  });
});
