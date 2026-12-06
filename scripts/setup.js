import process from 'node:process'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, constants } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'

function install(args) {
  const result = spawnSync(npmCommand, args, {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status || 1)
}

install(['install'])
install(['--prefix', 'backend', 'install'])

const examplePath = resolve(repoRoot, 'backend', '.env.example')
const envPath = resolve(repoRoot, 'backend', '.env')
if (!existsSync(envPath)) {
  copyFileSync(examplePath, envPath, constants.COPYFILE_EXCL)
  console.log('Created backend/.env from the example. Edit its JWT_SECRET and GROQ_API_KEY before starting.')
} else {
  console.log('backend/.env already exists; edit its secrets if needed.')
}
