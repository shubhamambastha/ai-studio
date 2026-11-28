import { BadRequestException, Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { config } from '../config.js';
import { AuthService } from './auth.service.js';
import { Public } from './public.decorator.js';
import { COOKIE, SESSION_TTL_SECONDS, signSession } from './session.js';

const OWNER = { user: { id: 'owner', role: 'owner' } };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { password?: unknown }, @Res({ passthrough: true }) res: Response) {
    if (typeof body?.password !== 'string' || !body.password) throw new BadRequestException('password is required');
    await this.auth.login(body.password);
    res.cookie(COOKIE, signSession(config.sessionSecret), {
      httpOnly: true,
      sameSite: 'strict',
      secure: config.publicOrigin.startsWith('https:'), // browsers reject Secure cookies on plain http, except localhost
      maxAge: SESSION_TTL_SECONDS * 1000,
      path: '/',
    });
    return OWNER;
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(COOKIE, { path: '/' });
  }

  @Get('me')
  me() {
    return OWNER;
  }
}
