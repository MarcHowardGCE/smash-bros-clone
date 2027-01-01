import { defineConfig } from 'vitest/config';

export default defineConfig({
  envDir: process.env.SMASH_ENV_DIR,
	test: {
		environment: 'node',
		// Production fixtures rebuild the same client dist tree.
		fileParallelism: false,
		include: ['src/**/*.test.ts'],
	},
});
