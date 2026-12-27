import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { todayInTokyo } from "../../lib/tokyoDate"
import { FlashProvider } from "../shell/flash"
import { StockReductionPage } from "./StockReductionPage"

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

let role: "admin" | "recorder" = "admin"

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={["/movements/9/reduce"]}>
            <Routes>
              <Route path="/movements/:movementId/reduce" element={children} />
              <Route path="/home" element={<p>ダッシュボード</p>} />
              <Route path="/login" element={<p>ログイン</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<StockReductionPage />, { wrapper: Wrapper })
}

const movement = {
  id: 9,
  kind: "trouble",
  occurred_on: "2026-12-03",
  item_id: 2,
  item_name: "手袋",
  unit: "個",
  storage_location_id: 3,
  storage_location_name: "倉庫南",
  department_name: null,
  purpose_name: null,
  staff_member_name: null,
  quantity: "3",
  unit_price: 0,
  tax_included_amount: 0,
  supplier_name: null,
  trouble_reason: "defect",
  note: "破れ",
  reduced_quantity: "0",
  remaining_quantity: "3",
  can_reduce: true,
  can_delete: true,
}

describe("在庫を減らす", () => {
  beforeEach(() => {
    role = "admin"
    api.mockImplementation(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === "/me") {
        return {
          user: {
            email: role === "admin" ? "owner@example.com" : null,
            login_id: role === "admin" ? null : "ward0001",
            display_name: null,
            role,
            company_code: "company01",
            department_ids: [],
          },
        }
      }
      if (path === "/movements/9") return { movement }
      if (path === "/storage_locations") return { storage_locations: [{ id: 3, name: "倉庫南" }] }
      if (path.startsWith("/movements/context")) return { recent: [], current_quantity: "5", balance_on: "5", return_quote: null }
      if (path === "/movements" && options?.method === "POST") return { movements: [{ id: 30 }], warnings: [] }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("数量を入れて在庫を減らす記録を保存する", async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText("手袋 3個 不良品です。（数量未調整）")).toBeTruthy()
    const quantity = screen.getByRole("textbox", { name: "数量" })
    await user.clear(quantity)
    await user.type(quantity, "1")
    await user.click(screen.getByRole("button", { name: "保存" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/movements", {
        method: "POST",
        body: {
          kind: "stock_reduction",
          occurred_on: todayInTokyo(),
          source_movement_id: "9",
          note: "",
          lines: [{ item_id: 2, storage_location_id: "3", quantity: "1" }],
        },
      })
    })
    expect(await screen.findByText("記録しました。")).toBeTruthy()
  })

  it("記録者は在庫を減らす画面を開けない", async () => {
    role = "recorder"
    renderPage()
    expect(await screen.findByText("ダッシュボード")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "保存" })).toBeNull()
  })
})
