import { start } from './app';

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
