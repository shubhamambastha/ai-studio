import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { config } from '../config.js';
import { PUBLIC } from './public.decorator.js';
import { COOKIE, verifySession } from './session.js';

// Applied to every route. Writes must come from the configured origin (CSRF), and everything
// except @Public() routes needs a valid session cookie.
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== config.publicOrigin) {
      throw new ForbiddenException('Origin not allowed');
    }
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const cookie = req.headers.cookie?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
    if (cookie && verifySession(cookie.slice(COOKIE.length + 1), config.sessionSecret)) return true;
    throw new UnauthorizedException();
  }
}
