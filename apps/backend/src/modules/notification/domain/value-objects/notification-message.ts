export class NotificationMessage {
  static readonly MAX_LENGTH = 4000;

  private constructor(public readonly value: string) {}

  static of(message: string): NotificationMessage {
    if (!message || message.trim().length === 0) {
      throw new Error('Notification message cannot be empty');
    }

    if (message.length > NotificationMessage.MAX_LENGTH) {
      throw new Error(
        `Notification message cannot exceed ${NotificationMessage.MAX_LENGTH} characters`,
      );
    }

    return new NotificationMessage(message);
  }

  static truncating(message: string): NotificationMessage {
    return NotificationMessage.of(
      message.length > NotificationMessage.MAX_LENGTH
        ? `${message.slice(0, NotificationMessage.MAX_LENGTH - 1)}…`
        : message,
    );
  }
}
