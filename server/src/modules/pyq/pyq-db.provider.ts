import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, type PoolConfig, type QueryResultRow } from 'pg';

@Injectable()
export class PyqDbProvider implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PyqDbProvider.name);
  private pool: Pool | null = null;

  constructor(private readonly config: ConfigService) {}

  isEnabled(): boolean {
    return this.config.get<boolean>('pyqDatabase.enabled') === true;
  }

  async query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
    if (!this.isEnabled()) return [];
    const result = await this.poolFor().query<T>(text, params);
    return result.rows;
  }

  async onModuleInit() {
    if (!this.isEnabled()) {
      this.logger.warn('PYQ_DATABASE_URL is not set — past papers are disabled');
      return;
    }
    try {
      const [{ count }] = await this.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM pyq_papers WHERE ingestion_status = 'approved'`,
      );
      this.logger.log(`PYQ database connected (${count} approved papers)`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.error(`PYQ database connection failed: ${message}`);
    }
  }

  async onModuleDestroy() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  private poolFor(): Pool {
    if (!this.pool) {
      const connectionString = this.config.get<string>('pyqDatabase.url') ?? '';
      const config: PoolConfig = {
        connectionString: this.requiresTls(connectionString)
          ? connectionString.replace(/[?&]sslmode=[^&]*/gi, '').replace(/\?$/, '')
          : connectionString,
        max: 5,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
        application_name: 'matheo-pyq-readonly',
      };
      if (this.requiresTls(connectionString)) {
        config.ssl = { rejectUnauthorized: false };
      }
      this.pool = new Pool(config);
      this.pool.on('error', (error) => {
        this.logger.error(`PYQ pool error: ${error.message}`);
      });
    }
    return this.pool;
  }

  private requiresTls(connectionString: string): boolean {
    if (!connectionString || /localhost|127\.0\.0\.1/.test(connectionString)) return false;
    return (
      /sslmode=(require|verify-full|verify-ca|prefer)/i.test(connectionString) ||
      /supabase\.co|neon\.tech|render\.com|amazonaws\.com/i.test(connectionString)
    );
  }
}
