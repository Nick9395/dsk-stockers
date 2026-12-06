import { useQuery } from "@tanstack/react-query"
import { ApiError, api, type TaxQuote } from "../../lib/api"

export function IncludedPrice({
  taxRateNameId,
  unitPrice,
  on,
}: {
  taxRateNameId: string
  unitPrice: string
  on?: string
}) {
  const price = unitPrice.trim()
  const quote = useQuery({
    queryKey: ["tax-quote", taxRateNameId, price, on ?? ""],
    queryFn: () => {
      const params = new URLSearchParams({ tax_rate_name_id: taxRateNameId, unit_price: price })
      if (on) params.set("on", on)
      return api<TaxQuote>(`/tax_quote?${params.toString()}`)
    },
    enabled: taxRateNameId !== "" && price !== "",
    retry: false,
  })

  if (taxRateNameId === "" || price === "") return null
  if (quote.isPending) return <p className="auth-page__meta">税込の単価を計算しています。</p>
  if (quote.isError || !quote.data) {
    const message = quote.error instanceof ApiError ? quote.error.errors[0] : "税込の単価を計算できませんでした。"
    return <p className="auth-page__meta">{message}</p>
  }
  return <p className="auth-page__meta">単価（税込）は {quote.data.included_unit_price.toLocaleString("ja-JP")} 円です。</p>
}
