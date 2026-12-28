#!/usr/bin/env node
/**
 * Host-compatibility guard for the dsh-rust-exec bundle.
 *
 * Runs the *actual* DSH boot compatibility evaluator from the host installation against
 * packages/dsh-rust-exec/package.json, so a peer range that no longer covers the running
 * host fails here instead of at next restart. When no host installation can be located
 * (for example CI), the check is skipped with exit 0.
 *
 * Usage:
 *   node tools/host_compat_test.mjs
 *   DSH_INSTALL_DIR=<host>/node_modules/@deepseek-ai/dsh node tools/host_compat_test.mjs
 *
 * Exit 0 = compatible (or host unavailable / skipped), 1 = incompatible or evaluator error.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const pkgDir = resolve(join(scriptDir, '..', 'packages', 'dsh-rust-exec'))
const manifestPath = join(pkgDir, 'package.json')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

function findHost() {
  const installDir = process.env.DSH_INSTALL_DIR
  if (!installDir) return undefined
  const install = resolve(installDir)

  // DSH_INSTALL_DIR points at <app>/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh.
  let dir = install
  let exe
  for (let i = 0; i < 12; i += 1) {
    if (existsSync(join(dir, 'resources', 'app.asar'))) {
      for (const name of ['DeepSeek Harness.exe', 'deepseek-harness.exe']) {
        const candidate = join(dir, name)
        if (existsSync(candidate)) { exe = candidate; break }
      }
      if (exe) break
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  const boot = join(install, '..', 'dsh-app-boot', 'lib', 'index.js')
  return { boot, exe, install }
}

const host = findHost()
if (!host) {
  console.log('SKIP  DSH host installation not found (set DSH_INSTALL_DIR to enable)')
  process.exit(0)
}
if (!host.exe) {
  console.error('FATAL cannot locate the DSH executable above DSH_INSTALL_DIR')
  process.exit(1)
}

const bootUrl = pathToFileURL(host.boot).href
const probe = [
  `import { evaluatePluginCompatibility, getDshRuntimeVersion } from ${JSON.stringify(bootUrl)}`,
  `const manifest = JSON.parse(process.env.DSH_COMPAT_MANIFEST)`,
  `const runtime = getDshRuntimeVersion()`,
  `const issue = evaluatePluginCompatibility(manifest, {}, runtime)`,
  `if (issue) { console.error('unmet requirements: ' + JSON.stringify(issue.requirements)); process.exit(1) }`,
  `console.log('compatible: ' + manifest.name + '@' + manifest.version + ' with dsh ' + runtime)`,
].join('\n')

const result = spawnSync(host.exe, ['--input-type=module', '-e', probe], {
  encoding: 'utf8',
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    DSH_COMPAT_MANIFEST: JSON.stringify(manifest),
  },
})
if (result.error) {
  console.error(`FATAL failed to run host evaluator: ${result.error.message}`)
  process.exit(1)
}
if (result.stdout) process.stdout.write(result.stdout)
if (result.stderr) process.stderr.write(result.stderr)
if (result.status !== 0) {
  console.error(`FAIL  ${manifest.name}@${manifest.version} is incompatible with installed dsh`)
  process.exit(1)
}
