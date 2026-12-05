import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  NotificationService,
  SendNotificationRequest,
} from '../../domain/services/notification.service';

const NTFY_TIMEOUT_MS = 10_000;
const TOPIC_SUFFIX_PATTERN = /^[a-zA-Z0-9_-]{1,40}$/;

interface NtfyRequest {
  topic: string;
  message: string;
  title?: string;
  priority?: number;
  tags?: string[];
}

@Injectable()
export class NtfyNotificationService implements NotificationService {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly topicSuffix?: string;

  constructor(private readonly configService: ConfigService) {
    this.baseUrl =
      this.configService.get<string>('NTFY_BASE_URL') || 'https://ntfy.sh';
    this.apiKey = this.configService.get<string>('NTFY_API_KEY');
    const topicSuffix = this.configService.get<string>('NTFY_TOPIC_SUFFIX');
    if (topicSuffix && !TOPIC_SUFFIX_PATTERN.test(topicSuffix)) {
      throw new Error(
        'NTFY_TOPIC_SUFFIX must match [a-zA-Z0-9_-] and be at most 40 characters',
      );
    }
    this.topicSuffix = topicSuffix || undefined;
  }

  async send(request: SendNotificationRequest): Promise<void> {
    const payload: NtfyRequest = {
      topic: this.topicSuffix
        ? `${request.topic.value}-${this.topicSuffix}`
        : request.topic.value,
      message: request.message.value,
    };

    if (request.title) {
      payload.title = request.title.value;
    }

    if (request.priority) {
      payload.priority = request.priority;
    }

    if (request.tags && request.tags.length > 0) {
      payload.tags = request.tags;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    let response: Response;
    try {
      response = await fetch(this.baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(NTFY_TIMEOUT_MS),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      throw new Error(`Failed to send notification: ${message}`, {
        cause: error,
      });
    }

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Failed to send notification: ${response.status} ${response.statusText} - ${errorText}`,
      );
    }
  }
}
