import { Global, Inject, Injectable, Module, OnApplicationShutdown } from '@nestjs/common';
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
        return new Pool({ connectionString, max: 10 });
      },
    },
    PoolCloser,
  ],
  exports: [PG_POOL],
})
export class DbModule {}
