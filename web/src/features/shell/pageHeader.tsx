import { createContext, useCallback, useContext, useLayoutEffect, useState, type ReactNode } from "react"

export type PageHeaderValue = {
  title: string
  count: string | null
}

const emptyHeader: PageHeaderValue = { title: "", count: null }

type PageHeaderContextValue = {
  header: PageHeaderValue
  setHeader: (header: PageHeaderValue) => void
}

const PageHeaderContext = createContext<PageHeaderContextValue | null>(null)

export function PageHeaderProvider({ children }: { children: ReactNode }) {
  const [header, setHeaderState] = useState<PageHeaderValue>(emptyHeader)
  const setHeader = useCallback((next: PageHeaderValue) => {
    setHeaderState(next)
  }, [])
  return <PageHeaderContext.Provider value={{ header, setHeader }}>{children}</PageHeaderContext.Provider>
}

export function usePageHeaderState() {
  return useContext(PageHeaderContext)?.header ?? emptyHeader
}

// 各画面の見出しと件数を、共通ヘッダーへ渡す。
export function usePageHeader(title: string, count: string | null = null) {
  const setHeader = useContext(PageHeaderContext)?.setHeader
  useLayoutEffect(() => {
    setHeader?.({ title, count })
  }, [setHeader, title, count])
  useLayoutEffect(() => {
    return () => setHeader?.({ title: "", count: null })
  }, [setHeader])
}
