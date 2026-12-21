#!/usr/bin/env node
/**
 * One-click GitHub Pages publisher for ArkHD2D.
 *
 * Usage:
 *   node tools/deploy-gh-pages.mjs [--skip-test] [--skip-build] [--no-watch] [--remote origin] [--branch gh-pages]
 *   npm run deploy
 *
 * Runs tests & Vite production build, then syncs dist/ (+ .nojekyll) into an
 * orphan gh-pages branch via a temporary git worktree without touching the
 * current working tree or main branch.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');

function parseArgs(argv) {
  const opts = {
    skipTest: false,
    skipBuild: false,
    watch: true,
    remote: 'origin',
    branch: 'gh-pages',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--skip-test') opts.skipTest = true;
    else if (a === '--skip-build') opts.skipBuild = true;
    else if (a === '--no-watch') opts.watch = false;
    else if (a === '--remote' && argv[i + 1]) opts.remote = argv[++i];
    else if (a === '--branch' && argv[i + 1]) opts.branch = argv[++i];
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node tools/deploy-gh-pages.mjs [--skip-test] [--skip-build] [--no-watch] [--remote origin] [--branch gh-pages]');
      process.exit(0);
    }
  }
  return opts;
}

function run(cmd, args, { cwd = rootDir, inherit = true, quiet = false } = {}) {
  const res = execFileSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : ['ignore', 'pipe', quiet ? 'ignore' : 'pipe'],
  });
  return typeof res === 'string' ? res.trim() : '';
}

function measureDir(dir) {
  let files = 0;
  let bytes = 0;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) stack.push(full);
      else if (ent.isFile()) {
        files++;
        bytes += fs.statSync(full).size;
      }
    }
  }
  return { files, bytes };
}

function resolvePagesUrl(remoteUrl) {
  const m = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/i);
  if (!m) return null;
  return `https://${m[1].toLowerCase()}.github.io/${m[2]}/`;
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function watchPagesDeployment(pagesUrl, pushedHead) {
  let hasGh = false;
  try {
    run('gh', ['--version'], { inherit: false, quiet: true });
    hasGh = true;
  } catch {
    hasGh = false;
  }
  if (!hasGh) {
    console.log('[deploy] gh CLI not found; skipping deployment polling.');
    return;
  }

  console.log('[deploy] Waiting for GitHub Pages (pages-build-deployment)...');
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await sleep(4000);
    try {
      const raw = run(
        'gh',
        ['run', 'list', '--workflow', 'pages-build-deployment', '--limit', '3', '--json', 'databaseId,headSha,status,conclusion,url'],
        { inherit: false, quiet: true },
      );
      const runs = JSON.parse(raw);
      const match = runs.find(r => r.headSha === pushedHead) || runs[0];
      if (!match) continue;
      if (match.headSha !== pushedHead) {
        console.log('[deploy] Waiting for new pages-build-deployment run to register...');
        continue;
      }
      if (match.status === 'completed') {
        if (match.conclusion === 'success') {
          console.log(`[deploy] GitHub Pages deployed successfully! (${match.url})`);
          if (pagesUrl) console.log(`[deploy] Live URL: ${pagesUrl}`);
          return;
        }
        throw new Error(`GitHub Pages deployment finished with conclusion="${match.conclusion}" (${match.url})`);
      }
      console.log(`[deploy] Status: ${match.status}...`);
    } catch (err) {
      if (String(err.message || err).includes('conclusion=')) throw err;
    }
  }
  console.log('[deploy] Timed out waiting for pages-build-deployment; check GitHub Actions tab.');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const headSha = run('git', ['rev-parse', '--short', 'HEAD'], { inherit: false });
  const headSubject = run('git', ['log', '-1', '--pretty=%s'], { inherit: false });
  const remoteUrl = run('git', ['remote', 'get-url', opts.remote], { inherit: false });
  const pagesUrl = resolvePagesUrl(remoteUrl);

  console.log(`[deploy] Source HEAD: ${headSha} (${headSubject})`);

  if (!opts.skipTest) {
    console.log('[deploy] Step 1/4: Running unit tests...');
    run(process.execPath, ['--test', 'tools/character.test.mjs', 'tools/siege.test.mjs']);
  } else {
    console.log('[deploy] Step 1/4: Skipping unit tests (--skip-test).');
  }

  if (!opts.skipBuild) {
    console.log('[deploy] Step 2/4: Building production bundle...');
    run(process.execPath, [path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'build']);
  } else {
    console.log('[deploy] Step 2/4: Skipping Vite build (--skip-build).');
  }

  for (const rel of ['index.html', 'courtyard.html', 'assets/siege/catalog.json']) {
    if (!fs.existsSync(path.join(distDir, rel))) {
      throw new Error(`Missing expected build output: dist/${rel}`);
    }
  }
  const { files, bytes } = measureDir(distDir);
  console.log(`[deploy] Verified dist/: ${files} files, ${(bytes / 1024 / 1024).toFixed(2)} MB`);

  const stamp = `${Date.now()}-${process.pid}`;
  const tmpBranch = `gh-pages-deploy-${stamp}`;
  const tmpWorktree = path.join(os.tmpdir(), `arkhd2d-gh-pages-${stamp}`);

  console.log(`[deploy] Step 3/4: Syncing dist/ to orphan branch "${opts.branch}"...`);
  let pushedHead = '';
  try {
    run('git', ['worktree', 'add', '--orphan', '-b', tmpBranch, tmpWorktree], { inherit: false });
    fs.cpSync(distDir, tmpWorktree, { recursive: true });
    fs.writeFileSync(path.join(tmpWorktree, '.nojekyll'), '');

    run('git', ['add', '-A'], { cwd: tmpWorktree, inherit: false });
    run('git', ['commit', '-m', `deploy: sync dist from ${headSha}`], { cwd: tmpWorktree, inherit: false });
    pushedHead = run('git', ['rev-parse', 'HEAD'], { cwd: tmpWorktree, inherit: false });

    console.log(`[deploy] Step 4/4: Force-pushing ${pushedHead.slice(0, 7)} -> ${opts.remote}/${opts.branch}...`);
    run('git', ['push', '-f', opts.remote, `${tmpBranch}:${opts.branch}`], { cwd: tmpWorktree });
  } finally {
    try { run('git', ['worktree', 'remove', '--force', tmpWorktree], { inherit: false, quiet: true }); } catch {}
    try { fs.rmSync(tmpWorktree, { recursive: true, force: true }); } catch {}
    try { run('git', ['branch', '-D', tmpBranch], { inherit: false, quiet: true }); } catch {}
    try { run('git', ['worktree', 'prune'], { inherit: false, quiet: true }); } catch {}
  }

  if (opts.watch) {
    await watchPagesDeployment(pagesUrl, pushedHead);
  } else if (pagesUrl) {
    console.log(`[deploy] Pushed to ${opts.remote}/${opts.branch}. Live URL: ${pagesUrl}`);
  }
}

main().catch(err => {
  console.error('[deploy] Failed:', err.message || err);
  process.exit(1);
});
