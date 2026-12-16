# Project architecture rules

- Keep `@cloudflare/vite-plugin` and Vite pinned to exact compatible versions; newer transitive releases can generate invalid environment definitions during SSR builds.- Private question banks (answer keys, explanations) are loaded only into Lovable Cloud `content` rows; never commit them or their source JSON to the repo, which is public on GitHub.
