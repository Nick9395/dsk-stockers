import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { todayInTokyo } from "../../lib/tokyoDate"
import { readMovementDraft, writeMovementDraft } from "../masters/draft"
import { formatDashboardDate } from "./dashboard"
import { FlashProvider } from "../shell/flash"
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
        barcode: "TEBUKURO-L",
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
        <FlashProvider>
          <MemoryRouter>
            <Routes>
              <Route path="/" element={children} />
              <Route path="/inbound" element={<p>入庫画面</p>} />
              <Route path="/items/new" element={<p>物品登録</p>} />
              <Route path="/items/:itemId" element={<p>物品変更</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<HomePage />, { wrapper: Wrapper })
}

const owner = {
  email: "owner@example.com",
  login_id: null,
  display_name: null,
  role: "admin" as const,
  company_code: "company01",
  department_ids: [],
}

describe("ダッシュボード", () => {
  beforeEach(() => {
    localStorage.clear()
    api.mockImplementation(async (path: string) => {
      if (path === "/me") return { user: owner }
      if (path === "/item_requests") return { item_requests: [] }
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

  afterEach(() => {
    cleanup()
    api.mockReset()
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
    expect(screen.getByRole("button", { name: "ゴム手袋L　南倉庫　残り3箱　発注点5箱" })).toBeTruthy()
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

  it("発注点の通知を押すと、入庫の下書きを置き換えて入庫画面へ進む", async () => {
    const user = userEvent.setup()
    writeMovementDraft(owner, "inbound", {
      path: "/inbound",
      updatedAt: 1,
      recordKind: "inbound",
      occurredOn: "2026-01-01",
      staffMemberId: "9",
      supplierName: "古い仕入先",
      troubleReason: "",
      note: "",
      barcode: "",
      lines: [
        {
          itemId: "8",
          storageLocationId: "7",
          quantity: "4",
          unitPrice: "100",
          departmentId: "",
          purposeId: "",
        },
      ],
    })
    renderPage()
    await user.click(await screen.findByRole("button", { name: "ゴム手袋L　南倉庫　残り3箱　発注点5箱" }))
    expect(await screen.findByText("入庫画面")).toBeTruthy()
    expect(readMovementDraft(owner, "inbound")).toMatchObject({
      path: "/inbound",
      recordKind: "inbound",
      occurredOn: todayInTokyo(),
      staffMemberId: "",
      supplierName: "",
      barcode: "TEBUKURO-L",
      lines: [
        {
          itemId: "1",
          storageLocationId: "2",
          quantity: "",
          unitPrice: "",
        },
      ],
    })
  })

  it("記録者の発注点の通知は押せない", async () => {
    api.mockImplementation(async (path: string) => {
      if (path === "/me") {
        return {
          user: {
            email: null,
            login_id: "ward0001",
            display_name: null,
            role: "recorder",
            company_code: "company01",
            department_ids: [1],
          },
        }
      }
      if (path === "/item_requests") return { item_requests: [] }
      if (path === "/movements") return movementLists()
      throw new Error(path)
    })
    renderPage()
    expect(await screen.findByRole("heading", { name: "通知" })).toBeTruthy()
    expect(document.querySelector(".dashboard-shortage__line")?.textContent).toBe("ゴム手袋L　南倉庫　残り3箱　発注点5箱")
    expect(screen.queryByRole("button", { name: "ゴム手袋L　南倉庫　残り3箱　発注点5箱" })).toBeNull()
  })

  it("担当者の発注点の通知は入庫へ進める", async () => {
    api.mockImplementation(async (path: string) => {
      if (path === "/me") {
        return {
          user: {
            email: "editor@example.com",
            login_id: null,
            display_name: null,
            role: "editor",
            company_code: "company01",
            department_ids: [1],
          },
        }
      }
      if (path === "/item_requests") return { item_requests: [] }
      if (path === "/movements") return movementLists()
      throw new Error(path)
    })
    renderPage()
    expect(await screen.findByRole("button", { name: "ゴム手袋L　南倉庫　残り3箱　発注点5箱" })).toBeTruthy()
  })

  it("依頼の通知を開き、処理と通知の削除と取り下げの確認ができる", async () => {
    const user = userEvent.setup()
    const openRequest = {
      id: 11,
      kind: "unregistered_item",
      kind_label: "未登録物品の登録依頼",
      requested_on: "2026-12-20",
      body: "箱が足りない",
      barcode: "4901234567890",
      item_id: null,
      item_name: null,
      staff_member_id: null,
      staff_member_name: null,
      requester_name: "ward0001",
      status: "open",
      withdrawal_on: null,
      withdrawal_reason: "",
    }
    const withdrawing = {
      ...openRequest,
      id: 12,
      kind: "other",
      kind_label: "その他",
      status: "withdrawing",
      withdrawal_on: "2026-12-21",
      withdrawal_reason: "不要になった",
    }
    api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/me") return { user: owner }
      if (path === "/item_requests") return { item_requests: [openRequest, withdrawing] }
      if (path === "/item_requests/11") return { item_request: openRequest }
      if (path === "/item_requests/12") return { item_request: withdrawing }
      if (path === "/item_requests/11/dismiss" && options?.method === "POST") return undefined
      if (path === "/item_requests/12/confirm_withdrawal" && options?.method === "POST") return undefined
      if (path === "/movements") return movementLists()
      throw new Error(path)
    })
    renderPage()
    await user.click(await screen.findByRole("button", { name: "未登録物品の登録依頼があります（2026/12/20）" }))
    const detail = await screen.findByRole("dialog", { name: "依頼の詳細" })
    expect(detail.textContent).toContain("箱が足りない")
    await user.click(screen.getByRole("button", { name: "処理する" }))
    expect(await screen.findByText("物品登録")).toBeTruthy()

    cleanup()
    renderPage()
    await user.click(await screen.findByRole("button", { name: "未登録物品の登録依頼があります（2026/12/20）" }))
    await screen.findByRole("dialog", { name: "依頼の詳細" })
    await user.click(screen.getByRole("button", { name: "通知を削除" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/item_requests/11/dismiss", { method: "POST" })
    })

    cleanup()
    renderPage()
    await user.click(await screen.findByRole("button", { name: "依頼の取り下げの依頼があります（2026/12/21）" }))
    await screen.findByRole("dialog", { name: "依頼の詳細" })
    expect(screen.getByText("不要になった")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "確認" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/item_requests/12/confirm_withdrawal", { method: "POST" })
    })
  })
})
