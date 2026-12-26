import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  buildReleaseNotes,
  changelogSection,
  checkVersionConsistency,
  readVersion,
} from '../scripts/release-notes.mjs';

test('NOYAU — publication des versions', async (t) => {
  await t.test('versions cohérentes entre package.json, lock, CLI, traductions et CHANGELOG', () => {
    const { version, errors } = checkVersionConsistency();
    assert.deepEqual(errors, []);
    assert.match(version, /^\d+\.\d+\.\d+$/);
    const run = spawnSync(process.execPath, ['scripts/release-notes.mjs', '--check'], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, new RegExp(`Versions cohérentes pour ${version.replace(/\./g, '\\.')}`));
  });

  await t.test('notes de release : section du CHANGELOG, images Docker et lien de comparaison', () => {
    const version = readVersion();
    const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
    assert.ok(changelogSection(changelog, version), 'section de version absente du CHANGELOG');
    const notes = buildReleaseNotes({ version, changelog });
    const [major, minor] = version.split('.');
    assert.match(notes, /## Images Docker/);
    assert.ok(notes.includes(`docker pull nexos20/noyau:${version}`));
    assert.ok(notes.includes(`docker pull ghcr.io/nexos20lv/noyau:${version}`));
    assert.ok(notes.includes(`\`${major}.${minor}\``));
    assert.match(notes, /## Paquet npm/);
    assert.ok(notes.includes(`npm install -g noyau-cli@${version}`));
    assert.match(notes, /\*\*Changelog complet\*\* : https:\/\/github\.com\/nexos20lv\/noyau\//);
    assert.throws(() => buildReleaseNotes({ version: '9.9.9', changelog }), /absente/);
  });

  await t.test('le workflow Release crée le tag et la release, puis lance Docker une fois par tag', () => {
    const workflow = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
    assert.match(workflow, /scripts\/release-notes\.mjs --check/);
    assert.match(workflow, /scripts\/release-notes\.mjs > "\$NOTES_FILE"/);
    assert.match(workflow, /gh release create "\$TAG" --title "NOYAU \$\{TAG#v\}" --notes-file "\$NOTES_FILE"/);
    assert.match(workflow, /--generate-notes/);
    assert.match(workflow, /git push origin "\$TAG"/);
    assert.match(workflow, /actions: write/);
    assert.match(workflow, /gh run list --workflow docker\.yml --branch "\$TAG"/);
    assert.match(workflow, /gh workflow run docker\.yml --ref "\$TAG"/);
  });

  await t.test('le workflow Release publie noyau-cli sur npm une seule fois par version', () => {
    const workflow = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
    assert.match(workflow, /NPM_TOKEN: \$\{\{ secrets\.NPM_TOKEN \}\}/);
    assert.match(workflow, /npm view "noyau-cli@\$\{VERSION\}" version/);
    assert.match(workflow, /npm run sync:cli/);
    assert.match(workflow, /git diff --exit-code -- packages\/noyau-cli/);
    assert.match(workflow, /NPM_CONFIG_USERCONFIG="\$RUNNER_TEMP\/npmrc"/);
    assert.match(workflow, /npm publish \.\/packages\/noyau-cli/);
    assert.match(workflow, /NPM_TOKEN: \$\{\{ secrets\.NPM_TOKEN \}\}/);
    // Repli sans secret : Trusted Publishing (OIDC).
    assert.match(workflow, /id-token: write/);
    assert.match(workflow, /npm install -g npm@latest/);
    assert.match(workflow, /::add-mask::\$\{NPM_TOKEN\}/);
    // Le jeton n'apparaît jamais en clair dans le fichier de workflow.
    assert.doesNotMatch(workflow, /npm_[A-Za-z0-9]{20,}/);
  });

  await t.test('le workflow Docker publie les tags de version sur un tag v*', () => {
    const workflow = readFileSync(new URL('../.github/workflows/docker.yml', import.meta.url), 'utf8');
    assert.match(workflow, /tags: \['v\*'\]/);
    assert.match(workflow, /workflow_dispatch:/);
    assert.match(workflow, /type=semver,pattern=\{\{version\}\}/);
    assert.match(workflow, /type=semver,pattern=\{\{major\}\}\.\{\{minor\}\}/);
  });
});
