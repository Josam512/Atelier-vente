/** Apercu de calibre : contour OMA importe, ou forme generique choisie. */

import { GENERIC_SHAPES, genericShapePoints, shapeToSvgPath, type GenericShapeId } from '@/domain/oma'

export function ShapePreview({
  points,
  shape,
  a,
  b,
  className,
  showBox = true,
}: {
  points?: Array<[number, number]>
  shape?: GenericShapeId
  a?: number | null
  b?: number | null
  className?: string
  showBox?: boolean
}) {
  const resolved =
    points && points.length > 2
      ? points
      : genericShapePoints(shape ?? 'ovale', a ?? 52, b ?? undefined)
  const path = shapeToSvgPath(resolved)
  const xs = resolved.map((p) => p[0])
  const ys = resolved.map((p) => p[1])
  const width = Math.max(...xs) - Math.min(...xs)
  const height = Math.max(...ys) - Math.min(...ys)
  const pad = 6

  return (
    <svg
      className={className}
      viewBox={`${Math.min(...xs) - pad} ${-Math.max(...ys) - pad} ${width + pad * 2} ${height + pad * 2}`}
      role="img"
      aria-label="Aperçu du calibre"
    >
      {showBox && (
        <rect
          x={Math.min(...xs)}
          y={-Math.max(...ys)}
          width={width}
          height={height}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.18}
          strokeDasharray="2 2"
          strokeWidth={0.5}
        />
      )}
      <path d={path} fill="currentColor" fillOpacity={0.07} stroke="currentColor" strokeWidth={1} />
    </svg>
  )
}

export { GENERIC_SHAPES }
