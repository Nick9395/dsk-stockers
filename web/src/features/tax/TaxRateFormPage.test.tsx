import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { formatDisplayDate } from "../../lib/tokyoDate"
import { FlashProvider } from "../shell/flash"
import { TaxRateFormPage } from "./TaxRateFormPage"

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
          <MemoryRouter initialEntries={["/tax-rates/10"]}>
            <Routes>
              <Route path="/tax-rates/:rateId" element={children} />
              <Route path="/tax-rates" element={<p>税率一覧</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<TaxRateFormPage />, { wrapper: Wrapper })
}

describe("税率の変更", () => {
  beforeEach(() => {
    api.mockImplementation(async (path: string, options?: { method?: string }) => {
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
      if (path === "/tax_rates/10" && options?.method === "PATCH") return { tax_rate: { id: 10 } }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("既存の税率を読み込み、税率を変えて保存する", async () => {
    const user = userEvent.setup()
    renderPage()
    const name = await screen.findByLabelText("名称")
    expect((name as HTMLInputElement).value).toBe("標準")
    const rate = screen.getByLabelText("税率（%）")
    expect((rate as HTMLInputElement).value).toBe("10")
    expect(screen.getByRole("button", { name: formatDisplayDate("2019-10-01") })).toBeTruthy()
    await user.clear(rate)
    await user.type(rate, "8")
    await user.click(screen.getByRole("button", { name: "保存" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/tax_rates/10", { method: "PATCH", body: { rate: "8", effective_on: "2019-10-01" } })
    })
    expect(api.mock.calls.some((call) => call[0] === "/tax_rate_names/1")).toBe(false)
    expect(await screen.findByText("税率一覧")).toBeTruthy()
  })
})
