import { registerAs } from '@nestjs/config';

export default registerAs('pyqDatabase', () => ({
  url: process.env.PYQ_DATABASE_URL ?? '',
  enabled: Boolean(process.env.PYQ_DATABASE_URL?.trim()),
}));
