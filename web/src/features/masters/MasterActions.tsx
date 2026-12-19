import { Link } from "react-router"
import { shortButtonClass } from "../users/actionButtons"

export const masterButtonClass =
  "inline-flex min-h-12 cursor-pointer items-center justify-center border border-heading bg-heading px-4 text-base text-white no-underline hover:border-[#333] hover:bg-[#333] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-heading"

export function MasterActions({
  createTo,
  createLabel,
  importTo,
  importLabel,
  backTo,
  backLabel,
}: {
  createTo: string
  createLabel: string
  importTo?: string
  importLabel?: string
  backTo: string
  backLabel: string
}) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
      <Link className={masterButtonClass} to={createTo}>
        {createLabel}
      </Link>
      {importTo && importLabel ? (
        <Link className={masterButtonClass} to={importTo}>
          {importLabel}
        </Link>
      ) : null}
      <Link className={masterButtonClass} to={backTo}>
        {backLabel}
      </Link>
    </div>
  )
}

const deleteButtonClass = "master-form-actions__delete"

export function MasterFormActions({
  submitLabel,
  backTo,
  submitting = false,
  deleteLabel,
  onDelete,
}: {
  submitLabel: string
  backTo: string
  submitting?: boolean
  deleteLabel?: string
  onDelete?: () => void
}) {
  return (
    <div className="master-form-actions-frame">
      <div className="master-form-actions">
        <div className="master-form-actions__row">
          <button className={shortButtonClass} type="submit" disabled={submitting}>
            {submitLabel}
          </button>
          <Link className={shortButtonClass} to={backTo}>
            もどる
          </Link>
        </div>
        {deleteLabel && onDelete ? (
          <button className={deleteButtonClass} type="button" onClick={onDelete} disabled={submitting}>
            {deleteLabel}
          </button>
        ) : null}
      </div>
    </div>
  )
}

export function MasterBackButton({ to }: { to: string }) {
  return (
    <div className="mt-6 flex justify-center">
      <Link className={shortButtonClass} to={to}>
        もどる
      </Link>
    </div>
  )
}

export function MasterFooterLink({ to, children, className = "" }: { to: string; children: string; className?: string }) {
  return (
    <div className="mt-6 flex justify-center">
      <Link className={`${masterButtonClass} ${className}`} to={to}>
        {children}
      </Link>
    </div>
  )
}
