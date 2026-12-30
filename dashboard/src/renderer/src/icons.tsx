/** Weather, drawn from a few shared shapes on a 48-unit grid. */
export function WeatherIcon({ code, night = false }: { code: number; night?: boolean }) {
  const clear = code <= 1
  const partly = code === 2
  const fog = code === 45 || code === 48
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86
  const storm = code >= 95
  const rain = code >= 51 && !snow && !storm
  const low = fog || snow || storm || rain
  return (
    <svg className="weather-icon" viewBox="0 0 48 48" aria-hidden="true">
      {(clear || partly) && (
        <g transform={partly ? 'translate(9 -5) scale(.8)' : undefined}>
          {night ? (
            <path className="disc" d="M30 7a17 17 0 1 0 11 24A15 15 0 0 1 30 7Z" />
          ) : (
            <>
              <circle className="disc" cx="24" cy="24" r="10" />
              <path className="rays" d="M24 5v4M24 39v4M5 24h4M39 24h4M10.6 10.6l2.8 2.8M34.6 34.6l2.8 2.8M10.6 37.4l2.8-2.8M34.6 13.4l2.8-2.8" />
            </>
          )}
        </g>
      )}
      {!clear && (
        <path
          className="cloud"
          transform={low ? 'translate(0 -7)' : partly ? 'translate(-1 3)' : undefined}
          d="M14 37a9 9 0 0 1-1.2-17.9A12 12 0 0 1 35.6 21 8 8 0 0 1 35 37Z"
        />
      )}
      {rain && <path className="drops" d="M16 35l-2.5 7M25 35l-2.5 7M34 35l-2.5 7" />}
      {storm && <path className="bolt" d="M26 28l-8 10h6l-2 8 9-11h-6l3-7Z" />}
      {snow && <path className="flakes" d="M15 37v.01M24 41v.01M33 37v.01M19.500 44v.01M28.500 45v.01" />}
      {fog && <path className="drops" d="M10 36h28M15 42h18" />}
    </svg>
  )
}

export const GearIcon = () => (
  <svg className="line-icon" viewBox="0 0 48 48" aria-hidden="true">
    <path d="M8 15h18M38 15h2M8 33h2M22 33h18" />
    <circle cx="32" cy="15" r="5" />
    <circle cx="16" cy="33" r="5" />
  </svg>
)

const icon = (path: string) => () => (
  <svg className="line-icon" viewBox="0 0 48 48" aria-hidden="true">
    <path d={path} />
  </svg>
)
export const PauseIcon = icon('M17 13v22M31 13v22')
export const PlayIcon = icon('M17 11l20 13-20 13Z')
export const CloseIcon = icon('M13 13l22 22M35 13L13 35')
