import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HistoryPage } from "./HistoryPage"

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
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    )
  }
  return render(<HistoryPage />, { wrapper: Wrapper })
}

describe("履歴の単価", () => {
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
      if (path === "/departments") return { departments: [] }
      if (path === "/storage_locations") return { storage_locations: [] }
      if (path.startsWith("/movements/history")) {
        return {
          entries: [
            {
              entry_type: "movement",
              id: 1,
              kind: "inbound",
              occurred_on: "2026-12-01",
              item_name: "手袋",
              unit: "箱",
              quantity: "2",
              storage_location_name: "倉庫南",
              department_name: null,
              purpose_name: null,
              staff_member_name: null,
              unit_price: 132,
              tax_included_amount: 264,
              balance: "2",
              can_delete: false,
              deleted_by_name: null,
            },
            {
              entry_type: "deletion",
              id: 2,
              kind: "deletion",
              occurred_on: "2026-12-02",
              item_name: "手袋",
              unit: "箱",
              quantity: "1",
              storage_location_name: null,
              department_name: null,
              purpose_name: null,
              staff_member_name: null,
              unit_price: null,
              tax_included_amount: null,
              balance: null,
              can_delete: false,
              deleted_by_name: "契約者",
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

  it("表に単価を出し、削除ログの単価は空にする", async () => {
    renderPage()
    expect(await screen.findByRole("columnheader", { name: "単価" })).toBeTruthy()
    const rows = await screen.findAllByRole("row")
    const movement = rows.find((row) => row.textContent?.includes("入庫"))
    const deletion = rows.find((row) => row.textContent?.includes("削除"))
    expect(movement?.textContent).toContain("132円")
    expect(deletion?.textContent).not.toContain("円")
  })
})
