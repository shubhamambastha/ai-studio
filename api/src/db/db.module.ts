import { Global, Inject, Injectable, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';

export const PG_POOL = 'PG_POOL';
export const InjectPool = () => Inject(PG_POOL);

@Injectable()
class PoolCloser implements OnApplicationShutdown {
  constructor(@InjectPool() private readonly pool: Pool) {}
  onApplicationShutdown() {
    return this.pool.end();
  }
}

// One pool for the whole API. Repositories use raw SQL with parameters.
@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      useFactory: () => {
        const connectionString = process.env.DATABASE_URL;
        if (!connectionString) throw new Error('DATABASE_URL is required');
        const pool = new Pool({ connectionString, max: 10 });
        // An idle connection dropped by the database emits "error". Unhandled, it kills the process.
        pool.on('error', (err) => new Logger('Db').error(`Idle connection lost: ${err.message}`));
        return pool;
      },
    },
    PoolCloser,
  ],
  exports: [PG_POOL],
})
export class DbModule {}
