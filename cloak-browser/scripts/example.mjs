// Run with: node ~/.agents/skills/cloak-browser/scripts/example.mjs
// Requires the free key from `cloakbrowser login` (see SKILL.md).
import { launch } from '/home/nfisher/.agents/skills/cloak-browser/scripts/cloak.mjs';

const h = await launch({
  url: 'https://example.com',
  humanize: true,
  // profile: 'example', // uncomment to keep cookies and the fingerprint seed
});
try {
  console.log('title:', await h.page.title());
  console.log('webdriver:', await h.page.evaluate(() => navigator.webdriver));
  await h.page.screenshot({ path: '/tmp/opencode/cloak-example.png' });
  console.log('screenshot: /tmp/opencode/cloak-example.png');
} finally {
  await h.close();
}
