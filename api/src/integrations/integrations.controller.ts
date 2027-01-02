import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { config } from '../config.js';
import { DRIVE, IntegrationsService } from './integrations.service.js';
import * as s from './integrations.schema.js';

// The owner's side (cookie, and Origin on writes). The worker's side is POST /internal/integrations/:provider/health.
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly svc: IntegrationsService) {}

  @Get()
  list() {
    return this.svc.list();
  }

  /** Returns Google's consent address. Settings sends the browser there. */
  @Post('google_drive/authorize')
  @HttpCode(200)
  async authorize(@Body({ schema: s.driveAuthorize }) body: s.DriveAuthorize) {
    return { url: await this.svc.startDriveAuthorization(body.clientId, body.clientSecret), redirectUri: this.svc.redirectUri() };
  }

  /** Google sends the browser here. It is a GET with the owner's cookie, so it must not change anything without a matching state. */
  @Get('google_drive/callback')
  async callback(@Query({ schema: s.callbackQuery }) q: s.CallbackQuery, @Res() res: Response) {
    const r = await this.svc.finishDriveAuthorization(q);
    const back = new URL('/settings', config.publicOrigin);
    back.searchParams.set('integration', DRIVE);
    back.searchParams.set('status', r.ok ? 'ok' : r.why);
    res.redirect(303, back.toString());
  }

  @Post(':provider/test')
  @HttpCode(200)
  test(@Param('provider') provider: string) {
    if (provider === DRIVE) return this.svc.testDrive();
    if (provider === 'vidiq') return this.svc.testVidiq();
    if (provider === 'clickup' || provider === 'notifications') return { ok: false, message: 'This one is checked when it is used. The status above shows the last result.' };
    throw new NotFoundException('Integration not found');
  }
}
