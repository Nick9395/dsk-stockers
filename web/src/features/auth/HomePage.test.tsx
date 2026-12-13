import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { formatDashboardDate } from "./dashboard"
import { HomePage } from "./HomePage"

const api = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", () => ({ api }))

const latest = [
  {
    id: 8,
    kind: "trouble",
    occurred_on: "2026-12-12",
    item_name: "ゴム手袋L",
    unit: "箱",
    quantity: "1",
    balance: null,
    storage_location_name: "南倉庫",
    staff_member_name: "山田",
    trouble_reason: "defect",
  },
  {
    id: 3,
    kind: "inbound",
    occurred_on: "2026-08-20",
    item_name: "単3電池",
    unit: "個",
    quantity: "20",
    balance: "35",
    storage_location_name: "北倉庫",
    staff_member_name: "佐藤",
    trouble_reason: null,
  },
]

function movementLists(year = 2026) {
  return {
    inbound: [],
    outbound: [],
    trouble: [],
    latest,
    shortages: [
      {
        item_id: 1,
        storage_location_id: 2,
        item_name: "ゴム手袋L",
        storage_location_name: "南倉庫",
        unit: "箱",
        quantity: "3",
        reorder_point: "5",
      },
    ],
    contribution: {
      year,
      years: [2026, 2025, 2024],
      counts: year === 2026 ? { "2026-08-20": 12, "2026-12-12": 1 } : { "2024-06-01": 2 },
    },
  }
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter>
          {children}
        </MemoryRouter>
      </QueryClientProvider>
    )
  }
  return render(<HomePage />, { wrapper: Wrapper })
}

describe("ダッシュボード", () => {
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
      if (path === "/movements") return movementLists()
      if (path === "/movements?year=2024") return movementLists(2024)
      if (path === "/movements/8") {
        return {
          entry: {
            entry_type: "movement",
            id: 8,
            kind: "trouble",
            occurred_on: "2026-12-12",
            item_name: "ゴム手袋L",
            unit: "箱",
            quantity: "1",
            storage_location_name: "南倉庫",
            department_name: "南病棟",
            purpose_name: null,
            staff_member_name: "山田",
            trouble_reason: "defect",
            reduced_quantity: "0",
            can_reduce: true,
            unit_price: null,
            tax_category: null,
            tax_rate: null,
            tax_excluded_amount: null,
            tax_amount: null,
            tax_included_amount: null,
            supplier_name: "山田商店",
            note: "破れ",
            recorded_by_name: "契約者",
            balance: null,
            can_delete: true,
            deleted_by_name: null,
          },
        }
      }
      throw new Error(path)
    })
  })

  it("最新10件の表と、塗られた日の履歴へのリンクを出す", async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByRole("heading", { name: "通知" })).toBeTruthy()
    const shortage = document.querySelector(".dashboard-shortage__line")
    expect(shortage).not.toBeNull()
    if (!shortage) throw new Error("通知行がありません")
    expect(shortage.textContent).toBe("ゴム手袋L　南倉庫　残り3箱　発注点5箱")
    expect(shortage.className).toContain("dashboard-shortage__line")
    expect(screen.getByRole("heading", { name: "最新情報" }).compareDocumentPosition(shortage) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(screen.getByRole("heading", { name: "2026年のチーム貢献" })).toBeTruthy()
    expect(screen.queryByRole("heading", { name: "入庫" })).toBeNull()
    expect(screen.queryByText("会社全体の入庫です。新しい順に表示します。")).toBeNull()
    expect(document.querySelector(".history-card__date")?.textContent).toBe(formatDashboardDate("2026-12-12"))
    expect(screen.getByText("トラブル")).toBeTruthy()
    const table = screen.getByRole("table")
    expect(table.textContent).toContain(formatDashboardDate("2026-12-12"))
    expect(table.textContent).toContain("トラブル記録（不良品）")
    expect(table.textContent).toContain("20個")
    expect(table.textContent).toContain("35個")
    expect(screen.getByRole("link", { name: "履歴を見る" }).getAttribute("href")).toBe("/history")
    await user.click(screen.getByRole("row", { name: /ゴム手袋L/ }))
    expect(await screen.findByRole("dialog", { name: "記録の詳細" })).toBeTruthy()
    expect(screen.getByText("破れ")).toBeTruthy()
    expect(screen.getByText("山田商店")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "閉じる" }))
    expect(screen.queryByRole("dialog")).toBeNull()
    const filled = screen.getByRole("link", { name: `${formatDashboardDate("2026-08-20")} 12件` })
    expect(filled.getAttribute("href")).toBe("/history?occurred_on=2026-08-20")
    expect(filled.className).toContain("contribute__cell--10")
    expect(screen.queryByRole("link", { name: `${formatDashboardDate("2026-01-02")} 0件` })).toBeNull()

    await user.click(screen.getByRole("button", { name: "2024年" }))
    await waitFor(() => {
      expect(api.mock.calls.some((call) => call[0] === "/movements?year=2024")).toBe(true)
    })
    expect(await screen.findByRole("heading", { name: "2024年のチーム貢献" })).toBeTruthy()
    expect(screen.getByRole("link", { name: `${formatDashboardDate("2024-06-01")} 2件` }).getAttribute("href")).toBe(
      "/history?occurred_on=2024-06-01",
    )
  })
})
