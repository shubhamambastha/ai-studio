import { HttpException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { verify } from '@node-rs/argon2';
import { Pool } from 'pg';
import { config } from '../config.js';
import { InjectPool } from '../db/db.module.js';

const MAX_FAILURES = 5;
const WINDOW_MS = 5 * 60_000;

@Injectable()
export class AuthService {
  // ponytail: one in-memory counter for the single owner, reset on restart.
  // Per-IP or Redis-backed limits if the API is ever reachable by more than the owner.
  private failures: number[] = [];

  constructor(@InjectPool() private readonly pool: Pool) {}

  async login(password: string) {
    const now = Date.now();
    this.failures = this.failures.filter((t) => now - t < WINDOW_MS);
    if (this.failures.length >= MAX_FAILURES) throw new HttpException('Too many failed logins. Try again in a few minutes.', 429);
    if (!config.ownerPasswordHash) throw new ServiceUnavailableException('Owner password is not set. Run: npm run set-password');

    if (!(await verify(config.ownerPasswordHash, password))) {
      this.failures.push(now);
      await this.audit('anonymous', this.failures.length >= MAX_FAILURES ? 'locked' : 'failure');
      throw new UnauthorizedException('Wrong password');
    }
    this.failures = [];
    await this.audit('owner', 'success');
  }

  private audit(actor: string, outcome: string) {
    return this.pool.query(`insert into audit_events (actor, action, target, outcome) values ($1, 'auth.login', 'owner', $2)`, [actor, outcome]);
  }
}
