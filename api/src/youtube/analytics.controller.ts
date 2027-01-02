import { Controller, Get, UnprocessableEntityException } from '@nestjs/common';
import { IntegrationsService, YOUTUBE } from '../integrations/integrations.service.js';
import { channelAnalytics } from './analytics.js';

@Controller('youtube/analytics')
export class AnalyticsController {
  constructor(private readonly integrations: IntegrationsService) {}

  /** `{ connected: false }` until the owner has signed in. After that, real figures or a 422 with the reason, never a stand-in. */
  @Get()
  async read() {
    if (!(await this.integrations.hasSignIn(YOUTUBE))) return { connected: false as const };
    const t = await this.integrations.accessToken(YOUTUBE);
    if (!t.ok) throw new UnprocessableEntityException({ code: t.health === 'needs_reauth' ? 'YOUTUBE_NEEDS_REAUTH' : 'YOUTUBE_FAILED', message: t.message });
    try {
      return { connected: true as const, ...(await channelAnalytics(t.token, this.integrations.fetchFn)) };
    } catch (e) {
      throw new UnprocessableEntityException({ code: 'YOUTUBE_FAILED', message: e instanceof Error ? e.message : 'YouTube could not be read.' });
    }
  }
}
