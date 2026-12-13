import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { formatDisplayDate } from "../../lib/tokyoDate"
import { FlashProvider } from "../shell/flash"
import { TaxRatesPage } from "./TaxRatesPage"

const api = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", () => {
  class ApiError extends Error {
    status: number
    errors: string[]

    constructor(status: number, errors: string[]) {
      super(errors[0] ?? "操作に失敗しました。もう一度お試しください。")
      this.name = "ApiError"
      this.status = status
      this.errors = errors
    }
  }

  return { ApiError, api }
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={["/tax-rates"]}>
            <Routes>
              <Route path="/tax-rates" element={children} />
              <Route path="/home" element={<p>ダッシュボード</p>} />
              <Route path="/login" element={<p>ログイン</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<TaxRatesPage />, { wrapper: Wrapper })
}

describe("税率一覧", () => {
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
      if (path === "/tax_rate_names") {
        return {
          tax_rate_names: [
            {
              id: 1,
              name: "標準",
              rates: [{ id: 10, rate: 10, effective_on: "2019-10-01" }],
            },
          ],
        }
      }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("適用開始日を曜日つきで出す", async () => {
    renderPage()
    expect(await screen.findByRole("columnheader", { name: "適用開始日" })).toBeTruthy()
    const row = screen.getByRole("row", { name: /標準/ })
    expect(row.textContent).toContain(formatDisplayDate("2019-10-01"))
    expect(row.textContent).not.toContain("2019年10月1日")
  })
})
