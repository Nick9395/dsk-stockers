import { createContext, useCallback, useContext, useLayoutEffect, useState, type ReactNode } from "react"

export type PageHeaderValue = {
  title: string
  count: string | null
  hint: string | null
  searchLabel: string | null
}

const emptyHeader: PageHeaderValue = { title: "", count: null, hint: null, searchLabel: null }

type PageHeaderContextValue = {
  header: PageHeaderValue
  setHeader: (header: PageHeaderValue) => void
  searchQuery: string
  setSearchQuery: (query: string) => void
}

const PageHeaderContext = createContext<PageHeaderContextValue | null>(null)

export function PageHeaderProvider({ children }: { children: ReactNode }) {
  const [header, setHeaderState] = useState<PageHeaderValue>(emptyHeader)
  const [searchQuery, setSearchQuery] = useState("")
  const setHeader = useCallback((next: PageHeaderValue) => {
    setHeaderState(next)
    if (!next.searchLabel) setSearchQuery("")
  }, [])
  return (
    <PageHeaderContext.Provider value={{ header, setHeader, searchQuery, setSearchQuery }}>{children}</PageHeaderContext.Provider>
  )
}

export function usePageHeaderState() {
  return useContext(PageHeaderContext)?.header ?? emptyHeader
}

export function useHeaderSearch() {
  const context = useContext(PageHeaderContext)
  return {
    label: context?.header.searchLabel ?? null,
    query: context?.searchQuery ?? "",
    setQuery: context?.setSearchQuery ?? (() => undefined),
  }
}

// 各画面の見出しと件数を、共通ヘッダーへ渡す。searchLabel がある画面だけ、ヘッダーに絞り込み欄を出す。
export function usePageHeader(
  title: string,
  count: string | null = null,
  hint: string | null = null,
  searchLabel: string | null = null,
) {
  const setHeader = useContext(PageHeaderContext)?.setHeader
  useLayoutEffect(() => {
    setHeader?.({ title, count, hint, searchLabel })
  }, [setHeader, title, count, hint, searchLabel])
  useLayoutEffect(() => {
    return () => setHeader?.(emptyHeader)
  }, [setHeader])
}
