// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://4thground.consulting',
  output: 'static',
  trailingSlash: 'never',
  build: {
    format: 'file',
  },
});
