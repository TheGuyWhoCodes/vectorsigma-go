import type { RemoteState } from '@shared/types'
import { useEffect, useState } from 'react'
import { encode } from 'uqr'
import { Check } from './Check'
import { plainError, useLive } from './hooks'

/** Which phones may control this display, and how to add one. */
export function PhoneSettings() {
  const remote = useLive(window.dashboard.getRemote, window.dashboard.onRemote)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    // Tailscale may have changed since this was last open.
    void window.dashboard.checkRemoteAddress()
    // An invitation shouldn't outlive the screen it's shown on.
    return () => void window.dashboard.stopPairing()
  }, [])

  if (!remote) return null
  const { enabled, address, pairing, phones } = remote
  const attempt = (work: Promise<void>) => {
    setProblem('')
    return work.catch((error) => setProblem(plainError(error)))
  }

  return (
    <section>
      <h2>Phone app</h2>
      <Check checked={enabled} onChange={(on) => attempt(window.dashboard.setRemoteEnabled(on))}>
        Let paired phones control this display
      </Check>
      {(problem || remote.problem) && <p role="alert">{problem || remote.problem}</p>}
      {enabled && address && (
        <>
          <Reach address={address} />
          {pairing ? (
            <Invitation link={pairing.link} onCancel={() => attempt(window.dashboard.stopPairing())} />
          ) : (
            <button type="button" className="pair" onClick={() => attempt(window.dashboard.startPairing())}>
              Pair a phone
            </button>
          )}
        </>
      )}
      {phones.length > 0 && (
        <ul className="phones">
          {phones.map(({ id, name, pairedAt, connected }) => (
            <li key={id}>
              <span>
                <strong>{name}</strong>
                {connected ? 'Connected now' : `Paired ${new Date(pairedAt).toLocaleDateString([], { month: 'long', day: 'numeric' })}`}
              </span>
              <button type="button" className="quiet" aria-label={`Remove ${name}`} onClick={() => attempt(window.dashboard.removePhone(id))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Reach({ address }: { address: NonNullable<RemoteState['address']> }) {
  if (address.tailscale === 'ready') return <p>Phones on your Tailscale network reach it at {address.url}</p>
  return (
    <>
      <p>
        Only this computer can reach it so far.{' '}
        {address.tailscale === 'missing'
          ? 'Install Tailscale here and on your phone, then run this in a terminal:'
          : 'To let your phone in, run this in a terminal:'}
      </p>
      <code>{address.command}</code>
      <button type="button" className="quiet" onClick={() => void window.dashboard.checkRemoteAddress()}>
        Check again
      </button>
    </>
  )
}

function Invitation({ link, onCancel }: { link: string; onCancel: () => void }) {
  const { data, size } = encode(link, { ecc: 'M', border: 0 })
  const squares = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
  return (
    <div className="invitation">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Pairing code" shapeRendering="crispEdges">
        <path d={squares} />
      </svg>
      <div>
        <p>Scan this with the app. It works once, and for five minutes.</p>
        <p className="hint">Can't scan it? Open this link on the phone:</p>
        <code>{link}</code>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}
