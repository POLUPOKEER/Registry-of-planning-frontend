import { useEffect, useId, useRef } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { AlertCircle, FolderOpen, Search, X } from 'lucide-react'
import { errorMessage } from './api'

export function Button({ variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger'
}) {
  return <button type="button" className={'r-button r-button-' + variant + ' ' + className} {...props} />
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'red'; children: ReactNode }) {
  return <span className={'r-badge r-badge-' + tone}><span className="r-badge-dot" />{children}</span>
}

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return <header className="r-page-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {actions && <div className="r-actions">{actions}</div>}
  </header>
}

export function SearchField({ value, onChange, label, placeholder = label }: {
  value: string; onChange: (value: string) => void; label: string; placeholder?: string
}) {
  return <label className="r-search">
    <Search size={17} aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={placeholder} value={value}
      onChange={(event) => onChange(event.target.value)} />
  </label>
}

export function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={'r-field' + (wide ? ' r-wide' : '')}><span>{label}</span>{children}</label>
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={'r-notice' + (error ? ' r-notice-error' : '')} role={error ? 'alert' : 'status'}>
    <AlertCircle size={17} aria-hidden="true" /><div>{children}</div>
  </div>
}

export function RequestError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null
  return <Notice error>{errorMessage(error)} {onRetry && <Button variant="quiet" onClick={onRetry}>Повторить</Button>}</Notice>
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <div className="r-empty">
    <span className="r-empty-icon"><FolderOpen size={23} aria-hidden="true" /></span>
    <strong>{title}</strong>{text && <p>{text}</p>}{action}
  </div>
}

export function Modal({ title, onClose, children, wide = false }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const node = ref.current
    node?.showModal()
    return () => node?.close()
  }, [])
  return <dialog ref={ref} aria-labelledby={titleId} className={'r-dialog' + (wide ? ' r-dialog-wide' : '')}
    onCancel={(event) => { event.preventDefault(); onClose() }}>
    <div className="r-dialog-header"><h2 id={titleId}>{title}</h2>
      <Button variant="quiet" aria-label="Закрыть" onClick={onClose}><X size={20} /></Button>
    </div>
    {children}
  </dialog>
}

export function Table({ header, children }: { header: string[]; children: ReactNode }) {
  return <div className="r-table-scroll"><table className="r-table">
    <thead><tr>{header.map((label, index) => <th scope="col" key={index}>{label || <span className="r-sr">Действия</span>}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>
}

export function MatchesText({ title, subtitle }: { title: string; subtitle?: string }) {
  return <><strong className="r-cell-title">{title}</strong>{subtitle && <span className="r-cell-subtitle">{subtitle}</span>}</>
}

export function matchesSearch(query: string, ...parts: Array<string | null | undefined>) {
  const needle = query.trim().toLocaleLowerCase('ru')
  return !needle || parts.some((part) => part?.toLocaleLowerCase('ru').includes(needle))
}
