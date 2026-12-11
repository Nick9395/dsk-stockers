import { Link } from "react-router"

export const masterButtonClass =
  "inline-flex min-h-12 cursor-pointer items-center justify-center border border-heading bg-heading px-4 text-base text-white no-underline hover:border-[#333] hover:bg-[#333] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-heading"

export function MasterActions({
  createTo,
  createLabel,
  backTo,
  backLabel,
}: {
  createTo: string
  createLabel: string
  backTo: string
  backLabel: string
}) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
      <Link className={masterButtonClass} to={createTo}>
        {createLabel}
      </Link>
      <Link className={masterButtonClass} to={backTo}>
        {backLabel}
      </Link>
    </div>
  )
}

export function MasterFooterLink({ to, children }: { to: string; children: string }) {
  return (
    <div className="mt-6 flex justify-center">
      <Link className={masterButtonClass} to={to}>
        {children}
      </Link>
    </div>
  )
}
