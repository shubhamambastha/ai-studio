import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query, Req, Res, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '../auth/public.decorator.js';
import { hasSession } from '../auth/session.js';
import { config } from '../config.js';
import { IntegrationsService, isGoogle, type GoogleProvider } from './integrations.service.js';
import * as s from './integrations.schema.js';

const google = (provider: string): GoogleProvider => {
  if (!isGoogle(provider)) throw new NotFoundException('Integration not found');
  return provider;
};

// The owner's side (cookie, and Origin on writes). The worker's side is POST /internal/integrations/:provider/health.
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly svc: IntegrationsService) {}

  @Get()
  list() {
    return this.svc.list();
  }

  /** Returns Google's consent address. Settings sends the browser there. */
  @Post(':provider/authorize')
  @HttpCode(200)
  async authorize(@Param('provider') provider: string, @Body({ schema: s.googleAuthorize }) body: s.GoogleAuthorize) {
    const p = google(provider);
    return { url: await this.svc.startAuthorization(p, body), redirectUri: this.svc.redirectUri(p) };
  }

  /**
   * Google sends the browser here. It is a GET with the owner's cookie, so it must not change anything without a matching state.
   * The cookie is SameSite=Strict, so the browser leaves it out when it arrives from Google. Hence @Public() and the check here:
   * the first visit answers a page that loads the same address again, from this site, and that one carries the cookie.
   */
  @Public()
  @Get(':provider/callback')
  async callback(@Param('provider') provider: string, @Query({ schema: s.callbackQuery }) q: s.CallbackQuery, @Req() req: Request, @Res() res: Response) {
    const p = google(provider);
    if (!hasSession(req.headers.cookie, config.sessionSecret)) {
      if (q.again) throw new UnauthorizedException(); // not logged in at all
      // URLSearchParams escapes quotes and angle brackets, so only the ampersands are left for HTML.
      const next = new URLSearchParams({ ...q, again: '1' }).toString().replaceAll('&', '&amp;');
      res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }).type('html');
      res.send(`<!doctype html><meta http-equiv="refresh" content="0;url=?${next}"><title>Connecting</title><p>Connecting…</p>`);
      return;
    }
    const r = await this.svc.finishAuthorization(p, q);
    const back = new URL('/settings', config.publicOrigin);
    back.searchParams.set('integration', p);
    back.searchParams.set('status', r.ok ? 'ok' : r.why);
    res.redirect(303, back.toString());
  }

  @Post(':provider/test')
  @HttpCode(200)
  test(@Param('provider') provider: string) {
    if (isGoogle(provider)) return this.svc.testGoogle(provider);
    if (provider === 'vidiq') return this.svc.testVidiq();
    if (provider === 'clickup' || provider === 'notifications') return { ok: false, message: 'This one is checked when it is used. The status above shows the last result.' };
    throw new NotFoundException('Integration not found');
  }
}
