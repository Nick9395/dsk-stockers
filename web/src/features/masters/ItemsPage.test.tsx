import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { PageHeaderProvider, useHeaderSearch } from "../shell/pageHeader"
import { ItemsPage } from "./ItemsPage"

const api = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", () => ({ api }))

const items = [
  {
    id: 1,
    name: "手袋",
    kind: "consumable",
    unit: "箱",
    tax_rate_name_id: 1,
    tax_rate_name: "標準",
    unit_price: 1200,
    reorder_point: null,
    category: null,
    management_number: null,
    barcode: null,
    note: null,
  },
  {
    id: 2,
    name: "電池",
    kind: "consumable",
    unit: "個",
    tax_rate_name_id: 1,
    tax_rate_name: "標準",
    unit_price: null,
    reorder_point: "5",
    category: null,
    management_number: null,
    barcode: null,
    note: "予備の手袋",
  },
]

function SearchField() {
  const search = useHeaderSearch()
  if (!search.label) return null
  return (
    <input
      aria-label={search.label}
      placeholder={search.label}
      value={search.query}
      onChange={(event) => search.setQuery(event.target.value)}
    />
  )
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <PageHeaderProvider>
          <MemoryRouter>
            <SearchField />
            {children}
          </MemoryRouter>
        </PageHeaderProvider>
      </QueryClientProvider>
    )
  }
  return render(<ItemsPage />, { wrapper: Wrapper })
}

describe("物品一覧", () => {
  beforeEach(() => {
    api.mockImplementation(async (path: string) => {
      if (path === "/me") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: null,
            role: "admin",
            company_code: "company01",
            department_ids: [],
          },
        }
      }
      if (path === "/items") return { items, limit: 1000, active_count: 2 }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("税抜単価を管理種別と税区分の間に出し、備考の一致はスタンプにする", async () => {
    const user = userEvent.setup()
    renderPage()
    const headers = await screen.findAllByRole("columnheader")
    expect(headers.map((header) => header.textContent)).toEqual(["品名", "単位", "管理種別", "税抜単価", "税区分"])
    expect(screen.getByRole("link", { name: "インポート" }).getAttribute("href")).toBe("/items/import")
    const table = screen.getByRole("table")
    expect(table.textContent).toContain("1,200円")
    const blankPrice = screen.getAllByRole("row").find((row) => row.textContent?.startsWith("電池"))
    expect(blankPrice?.querySelectorAll("td")[3]?.textContent).toBe("")
    expect(screen.getByText("個 / 消耗品 / - / 標準")).toBeTruthy()

    await user.type(screen.getByRole("textbox", { name: "品名など" }), "予備")
    expect(screen.getAllByText("備考").length).toBeGreaterThan(0)
    expect(screen.getAllByText("電池").length).toBeGreaterThan(0)
    expect(screen.queryByText("1,200円")).toBeNull()
  })

  it("詳細にバーコードを出し、長い値は32文字で省略する", async () => {
    const user = userEvent.setup()
    const longBarcode = "A".repeat(33)
    api.mockImplementation(async (path: string) => {
      if (path === "/me") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: null,
            role: "admin",
            company_code: "company01",
            department_ids: [],
          },
        }
      }
      if (path === "/items") {
        return {
          items: [
            { ...items[0], barcode: "TEBUKURO-L" },
            { ...items[1], barcode: longBarcode },
          ],
          limit: 1000,
          active_count: 2,
        }
      }
      throw new Error(path)
    })
    renderPage()
    const table = await screen.findByRole("table")
    await user.click(within(table).getByText("手袋"))
    const shortDialog = await screen.findByRole("dialog")
    expect(within(shortDialog).getByText("バーコード").nextElementSibling?.textContent).toBe("TEBUKURO-L")
    await user.click(within(shortDialog).getByRole("button", { name: "閉じる" }))

    await user.click(within(table).getByText("電池"))
    const longDialog = await screen.findByRole("dialog")
    expect(within(longDialog).getByText("バーコード").nextElementSibling?.textContent).toBe(`${"A".repeat(32)}...`)
    expect(within(longDialog).queryByText(longBarcode)).toBeNull()
  })
})
