import { execFile } from 'node:child_process'
import type { RemoteAddress } from '../shared/types'

/** The Mac app keeps its command inside itself. */
const COMMANDS = [
  'tailscale',
  '/usr/local/bin/tailscale',
  '/opt/homebrew/bin/tailscale',
  '/Applications/Tailscale.app/Contents/MacOS/Tailscale'
]

interface ServeConfig {
  TCP?: Record<string, { HTTPS?: boolean }>
  Web?: Record<string, { Handlers?: Record<string, { Proxy?: string }> }>
  Foreground?: Record<string, ServeConfig>
}

/** Finds the address that Tailscale forwards to a port here, in what `tailscale serve status --json` says. */
export function forwardedUrl(config: ServeConfig, port: number): string | null {
  for (const part of [config, ...Object.values(config.Foreground ?? {})]) {
    for (const [host, { Handlers }] of Object.entries(part.Web ?? {})) {
      if (!new RegExp(`^(https?://)?(127\\.0\\.0\\.1|localhost):${port}/?$`).test(Handlers?.['/']?.Proxy ?? '')) continue
      const outside = host.split(':').at(-1)!
      const scheme = part.TCP?.[outside]?.HTTPS ? 'https' : 'http'
      return new URL(`${scheme}://${host}`).origin
    }
  }
  return null
}

function run(command: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    // Without the variable, the Mac app's command may open the app instead.
    const env = { ...process.env, TAILSCALE_BE_CLI: '1' }
    execFile(command, args, { env, timeout: 4_000 }, (error, output) => {
      const missing = error && 'code' in error && (error.code === 'ENOENT' || error.code === 'EACCES')
      resolve(missing ? null : output)
    })
  })
}

export async function findAddress(port: number): Promise<RemoteAddress> {
  const here = `http://127.0.0.1:${port}`
  for (const command of COMMANDS) {
    const output = await run(command, ['serve', 'status', '--json'])
    if (output === null) continue
    let url: string | null = null
    try {
      url = forwardedUrl(JSON.parse(output), port)
    } catch {
      // Tailscale is there but signed out or stopped, so nothing is forwarded.
    }
    return { url: url ?? here, tailscale: url ? 'ready' : 'not-forwarding', command: `${command} serve --bg ${port}` }
  }
  return { url: here, tailscale: 'missing', command: `tailscale serve --bg ${port}` }
}
