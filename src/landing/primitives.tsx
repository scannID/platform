import { C } from './tokens'

export function Zigzag({ color = C.paperLt, flip = false }) {
  const teeth = 26

  const pts = Array.from({ length: teeth }, (_, i) => {
    const x = (i / teeth) * 100
    const y = i % 2 === 0 ? 0 : 100
    return `${x},${y}`
  }).join(' ')

  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={{
        width: '100%',
        height: 10,
        display: 'block',
        transform: flip ? 'scaleY(-1)' : 'none',
      }}
    >
      <polygon points={`0,100 ${pts} 100,100`} fill={color} />
    </svg>
  )
}

/* -------------------------------------------------------------
   Punch holes
   ------------------------------------------------------------- */

export function PunchHoles({ count = 14 }: { count?: number }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-evenly',
        padding: '0 6px',
      }}
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: C.paper,
          }}
        />
      ))}
    </div>
  )
}
