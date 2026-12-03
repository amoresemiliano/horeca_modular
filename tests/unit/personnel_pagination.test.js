import { describe, expect, it } from 'vitest';
import { pageWindow } from '../../src/modules/personnel-live/Pagination';

describe('Personnel pagination', () => {
  it('bounds the page after the result set shrinks', () => {
    expect(pageWindow(23, 4, 10)).toEqual({ page: 3, pages: 3, size: 10, offset: 20, end: 23, total: 23 });
  });

  it('supports all rows and an empty result set', () => {
    expect(pageWindow(23, 2, 'all')).toEqual({ page: 1, pages: 1, size: 'all', offset: 0, end: 23, total: 23 });
    expect(pageWindow(0, 0, 10)).toEqual({ page: 1, pages: 1, size: 10, offset: 0, end: 0, total: 0 });
  });
});
