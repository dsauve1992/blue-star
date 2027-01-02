import { NotificationMessage } from './notification-message';

describe('NotificationMessage', () => {
  it('should accept a valid message', () => {
    expect(NotificationMessage.of('Breakout on AAPL').value).toBe(
      'Breakout on AAPL',
    );
  });

  it.each([
    ['empty', ''],
    ['whitespace-only', '   '],
    ['4001 characters', 'a'.repeat(4001)],
  ])('should reject %s', (_label, value) => {
    expect(() => NotificationMessage.of(value)).toThrow();
  });

  it('should accept exactly 4000 characters', () => {
    expect(NotificationMessage.of('a'.repeat(4000)).value).toHaveLength(4000);
  });

  describe('truncating', () => {
    it('should keep text unchanged at exactly MAX_LENGTH', () => {
      const text = 'a'.repeat(NotificationMessage.MAX_LENGTH);

      expect(NotificationMessage.truncating(text).value).toBe(text);
    });

    it('should cut longer text to MAX_LENGTH ending in an ellipsis', () => {
      const { value } = NotificationMessage.truncating(
        'a'.repeat(NotificationMessage.MAX_LENGTH + 1000),
      );

      expect(value).toHaveLength(NotificationMessage.MAX_LENGTH);
      expect(value.endsWith('…')).toBe(true);
    });

    it.each([
      ['empty', ''],
      ['whitespace-only', '   '],
    ])('should reject %s', (_label, value) => {
      expect(() => NotificationMessage.truncating(value)).toThrow();
    });
  });
});
