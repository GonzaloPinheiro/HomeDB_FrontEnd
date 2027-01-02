import { ArrowDown, Loader2, Trash2 } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { InlineMessage } from '@/shared/components/InlineMessage'
import { Button } from '@/shared/components/ui/button'

import type { OrganizeMove } from '../schemas'

type OrganizeReviewProps = {
  moves: OrganizeMove[]
  deletions: string[]
  isPending: boolean
  onBack: () => void
  onConfirm: () => void
}

const PATH_CLASS = 'text-sm [overflow-wrap:anywhere]'

// CLAUDE.md §6.19, §11: segundo paso de organizar y confirmación de lo irreversible — adónde va
// cada archivo y la lista completa de lo que se borra. Con un destino ocupado no se puede seguir: el
// backend lo rechazaría entero (1036).
export function OrganizeReview({ moves, deletions, isPending, onBack, onConfirm }: OrganizeReviewProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const conflicts = moves.filter((move) => move.exists).length

  // El botón que traía el foco («Revisar») ya no está
  useEffect(() => headingRef.current?.focus(), [])

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-5 px-4 pb-4 lg:overflow-y-auto">
        <h3 ref={headingRef} tabIndex={-1} className="text-sm font-semibold text-text-primary outline-none">
          Revisa antes de confirmar
        </h3>

        {moves.length > 0 && (
          <section aria-label="Se moverán">
            <h4 className="text-xs font-semibold text-text-secondary">Se moverán · {moves.length}</h4>
            <ul className="divide-y divide-border-light">
              {moves.map((move) => (
                <li key={move.from} className="flex flex-col gap-1 py-2.5">
                  <span className={`${PATH_CLASS} text-text-muted`}>{move.from}</span>
                  <span className={`${PATH_CLASS} flex gap-1.5 font-medium text-text-primary`}>
                    <ArrowDown className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-label="a" />
                    {move.to}
                  </span>
                  {move.exists && <InlineMessage tone="critical">Ya hay un archivo con ese nombre</InlineMessage>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {deletions.length > 0 && (
          <section aria-label="Se borrarán">
            <h4 className="text-xs font-semibold text-text-secondary">Se borrarán · {deletions.length}</h4>
            <InlineMessage tone="warning" className="mt-2">
              No se pueden recuperar.
            </InlineMessage>
            <ul className="divide-y divide-border-light">
              {deletions.map((path) => (
                <li key={path} className={`${PATH_CLASS} flex gap-1.5 py-2.5 text-text-primary`}>
                  <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden />
                  {path}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 rounded-b-[14px] border-t border-border-light bg-card p-4 lg:static">
        {conflicts > 0 && (
          <span className="mr-auto text-xs text-text-secondary" role="status">
            {conflicts === 1 ? 'Hay un destino ocupado' : `Hay ${conflicts} destinos ocupados`}
          </span>
        )}
        <Button type="button" variant="outline" size="sm" onClick={onBack} disabled={isPending}>
          Volver
        </Button>
        <Button
          type="button"
          size="sm"
          variant={deletions.length > 0 ? 'destructive' : 'default'}
          onClick={onConfirm}
          disabled={isPending || conflicts > 0}
        >
          {isPending && <Loader2 className="animate-spin" />}
          {moves.length === 0 ? 'Borrar' : deletions.length > 0 ? 'Organizar y borrar' : 'Organizar'}
        </Button>
      </div>
    </>
  )
}
