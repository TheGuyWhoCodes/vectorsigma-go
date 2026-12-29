import { useState, type ReactNode } from 'react'

interface Props {
  checked: boolean
  onChange: (checked: boolean) => Promise<unknown>
  children: ReactNode
}

/** A checkbox that shows the choice at once, then settles on what really happened. */
export function Check({ checked, onChange, children }: Props) {
  const [wanted, setWanted] = useState<boolean | null>(null)
  const settle = () => setWanted(null)
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={wanted ?? checked}
        onChange={(event) => {
          setWanted(event.target.checked)
          onChange(event.target.checked).then(settle, settle)
        }}
      />
      {children}
    </label>
  )
}
