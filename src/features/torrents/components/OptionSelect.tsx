import type { ComponentPropsWithRef } from 'react'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'

type OptionSelectProps<T extends string> = Omit<ComponentPropsWithRef<typeof SelectTrigger>, 'value' | 'onChange'> & {
  /** Vacío = sin elegir: se ve el `placeholder`. */
  value: T | ''
  onChange: (value: string) => void
  options: readonly T[]
  labels: Record<T, string>
  placeholder?: string
}

/** Selector de una lista fija de opciones. Lo demás (`ref`, `aria-label`, clases…) va al botón. */
export function OptionSelect<T extends string>({ value, onChange, options, labels, placeholder, ...trigger }: OptionSelectProps<T>) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger {...trigger}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {labels[option]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
