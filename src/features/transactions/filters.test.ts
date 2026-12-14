import { filterFromParams } from './filters';

describe('filterFromParams', () => {
  it('reads valid filters and ignores invalid ones', () => {
    expect(
      filterFromParams(
        new URLSearchParams('account=3&category=x&type=transfer&from=2026-12-01&to=bad&q=%20kitchen%20'),
      ),
    ).toEqual({
      accountId: 3,
      type: 'transfer',
      from: '2026-12-01',
      search: 'kitchen',
    });
  });
});
