import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { Link, MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { CurrentUser, MovementContext } from "../../lib/api"
import { formatDisplayDate, todayInTokyo } from "../../lib/tokyoDate"
import { writeMovementDraft } from "../masters/draft"
import { FlashProvider } from "../shell/flash"
import { MessageBoxProvider } from "../shell/messageBox"
import { HintTip } from "../shell/HintTip"
import { PageHeaderProvider, usePageHeaderState } from "../shell/pageHeader"
import { MovementPage } from "./MovementPage"

function TestHeader() {
  const header = usePageHeaderState()
  if (!header.title) return null
  return (
    <header>
      <h1>{header.title}</h1>
      {header.hint ? <HintTip text={header.hint} /> : null}
    </header>
  )
}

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

let role: CurrentUser["user"]["role"] = "admin"
let recent: MovementContext["recent"] = []

function renderPage(kind: "inbound" | "outbound" = "inbound") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MessageBoxProvider>
          <PageHeaderProvider>
            <MemoryRouter initialEntries={[kind === "inbound" ? "/inbound" : "/outbound"]}>
              <TestHeader />
              <Routes>
                <Route path="/inbound" element={children} />
                <Route path="/outbound" element={children} />
                <Route path="/home" element={<p>ダッシュボード</p>} />
                <Route path="/items/new" element={<p>物品登録</p>} />
              </Routes>
            </MemoryRouter>
          </PageHeaderProvider>
          </MessageBoxProvider>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<MovementPage kind={kind} />, { wrapper: Wrapper })
}

describe("入庫の複数行", () => {
  beforeEach(() => {
    localStorage.clear()
    role = "admin"
    recent = []
    api.mockImplementation(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === "/me") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: null,
            role,
            company_code: "company01",
            department_ids: role === "recorder" ? [1] : [],
          },
        }
      }
      if (path === "/items") {
        return {
          items: [
            {
              id: 2,
              name: "手袋",
              kind: "consumable",
              unit: "箱",
              tax_rate_name_id: 1,
              tax_rate_name: "標準",
              unit_price: 120,
              reorder_point: null,
              category: null,
              management_number: null,
              barcode: "TEBUKURO",
              note: null,
            },
            {
              id: 4,
              name: "マスク",
              kind: "consumable",
              unit: "箱",
              tax_rate_name_id: 1,
              tax_rate_name: "標準",
              unit_price: 80,
              reorder_point: null,
              category: null,
              management_number: null,
              barcode: "MASK01",
              note: null,
            },
            {
              id: 5,
              name: "電池",
              kind: "consumable",
              unit: "個",
              tax_rate_name_id: 1,
              tax_rate_name: "標準",
              unit_price: 50,
              reorder_point: null,
              category: null,
              management_number: null,
              barcode: null,
              note: null,
            },
          ],
        }
      }
      if (path === "/storage_locations") return { storage_locations: [{ id: 3, name: "倉庫南" }] }
      if (path === "/departments") return { departments: [{ id: 1, name: "南病棟" }] }
      if (path === "/purposes") return { purposes: [] }
      if (path === "/staff_members") return { staff_members: [] }
      if (path === "/item_requests") return { item_requests: [] }
      if (path.startsWith("/movements/context")) {
        return { recent, current_quantity: "0", balance_on: "0", return_quote: null }
      }
      if (path.startsWith("/stock")) return { quantity: "0" }
      if (path.startsWith("/tax_quote")) {
        const price = new URLSearchParams(path.split("?")[1]).get("unit_price")
        return { included_unit_price: price === "200" ? 220 : 132, rate: 10, tax_rate_name: "標準" }
      }
      if (path === "/movements" && options?.method === "POST") return { movements: [], warnings: [] }
      if (path === "/item_requests" && options?.method === "POST") return { item_request: { id: 21 } }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("記録者には入庫画面を出さない", async () => {
    role = "recorder"
    renderPage()
    expect(await screen.findByText("ダッシュボード")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "保存" })).toBeNull()
  })

  it("1行を記録し、行追加は出さない", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("button", { name: "保存" })
    expect(screen.queryByRole("button", { name: "+ 行追加" })).toBeNull()
    expect(screen.queryByText("1行目")).toBeNull()

    await user.selectOptions(screen.getByRole("combobox", { name: "品名" }), "2")
    await user.selectOptions(screen.getByRole("combobox", { name: "保管場所" }), "3")
    await user.type(screen.getByRole("textbox", { name: "数量" }), "2")
    await user.click(screen.getByRole("button", { name: "保存" }))

    expect(api).toHaveBeenCalledWith(
      "/movements",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          kind: "inbound",
          lines: [expect.objectContaining({ item_id: "2", storage_location_id: "3", quantity: "2" })],
        }),
      }),
    )
  })

  it("直近の在庫は曜日つきの日付で出す", async () => {
    const user = userEvent.setup()
    recent = [{ occurred_on: "2026-12-13", kind: "inbound", quantity: "20", unit: "個", balance: "20" }]
    renderPage()
    await screen.findByRole("button", { name: "保存" })
    await user.selectOptions(screen.getByRole("combobox", { name: "品名" }), "2")
    await user.selectOptions(screen.getByRole("combobox", { name: "保管場所" }), "3")
    expect(await screen.findByText(`${formatDisplayDate("2026-12-13")} 入庫 20個 残20個`)).toBeTruthy()
    expect(screen.queryByText(/年.*月.*日/)).toBeNull()
  })

  it("税込単価はサーバーの見積もりを表示し、送る単価は税抜のまま", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("button", { name: "保存" })

    await user.click(screen.getByRole("button", { name: "ヒント" }))
    expect(screen.getByText("空欄のときは、物品の税抜単価を使います。")).toBeTruthy()
    await user.selectOptions(screen.getByRole("combobox", { name: "品名" }), "2")
    expect(await screen.findByText("単価（税込）は 132 円です。")).toBeTruthy()
    expect(screen.queryByText("空欄のときは、物品の税抜単価 120 円を使います。")).toBeNull()
    await user.type(screen.getByRole("textbox", { name: "税抜単価（任意）" }), "200")
    expect(await screen.findByText("単価（税込）は 220 円です。")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "保存" }))

    expect(api).toHaveBeenCalledWith(
      "/movements",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          lines: [expect.objectContaining({ item_id: "2", unit_price: "200" })],
        }),
      }),
    )
  })

  it("棚卸しは実数を送り、この日付の残りと差の表示を出す", async () => {
    const user = userEvent.setup()
    recent = [{ occurred_on: "2026-12-13", kind: "stocktake", quantity: "-2", unit: "箱", balance: "18" }]
    renderPage()
    await screen.findByRole("button", { name: "保存" })
    await user.selectOptions(screen.getByRole("combobox", { name: "種類" }), "stocktake")

    expect(screen.getByRole("heading", { name: "棚卸し" })).toBeTruthy()
    expect(screen.getByRole("textbox", { name: "実数" })).toBeTruthy()
    expect(screen.queryByRole("textbox", { name: "数量" })).toBeNull()
    expect(screen.queryByRole("textbox", { name: "税抜単価（任意）" })).toBeNull()
    expect(screen.queryByRole("combobox", { name: "部署" })).toBeNull()
    expect(screen.queryByRole("combobox", { name: "用途（任意）" })).toBeNull()

    await user.selectOptions(screen.getByRole("combobox", { name: "品名" }), "2")
    await user.selectOptions(screen.getByRole("combobox", { name: "保管場所" }), "3")
    expect(await screen.findByText("この日付の残りは 0箱 です。")).toBeTruthy()
    expect(screen.getByText(`${formatDisplayDate("2026-12-13")} 棚卸し 2箱減 残18箱`)).toBeTruthy()
    await user.type(screen.getByRole("textbox", { name: "実数" }), "18")
    await user.click(screen.getByRole("button", { name: "保存" }))

    const posted = api.mock.calls.find((call) => call[0] === "/movements" && call[1]?.method === "POST")
    expect(posted?.[1].body.kind).toBe("stocktake")
    expect(posted?.[1].body.lines).toEqual([
      expect.objectContaining({ item_id: "2", storage_location_id: "3", quantity: "18" }),
    ])
    expect(posted?.[1].body.lines[0].unit_price).toBeUndefined()
    expect(posted?.[1].body.lines[0].department_id).toBeUndefined()
    expect(posted?.[1].body.lines[0].purpose_id).toBeUndefined()
  })

  it("記録者の出庫画面には棚卸しを出さない", async () => {
    role = "recorder"
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MessageBoxProvider>
          <MemoryRouter initialEntries={["/outbound"]}>
            <Routes>
              <Route path="/outbound" element={<MovementPage kind="outbound" />} />
              <Route path="/home" element={<p>ダッシュボード</p>} />
            </Routes>
          </MemoryRouter>
          </MessageBoxProvider>
        </FlashProvider>
      </QueryClientProvider>,
    )

    const kind = await screen.findByRole("combobox", { name: "種類" })
    expect(within(kind).queryByRole("option", { name: "棚卸し" })).toBeNull()
    expect(within(kind).getByRole("option", { name: "出庫" })).toBeTruthy()
    expect(within(kind).getByRole("option", { name: "依頼" })).toBeTruthy()
  })

  it("出庫は単価欄を出さず、単価は送らない", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("button", { name: "保存" })
    await user.selectOptions(screen.getByRole("combobox", { name: "種類" }), "outbound")

    expect(screen.queryByRole("textbox", { name: "税抜単価（任意）" })).toBeNull()
    expect(screen.queryByText("空欄のときは、物品の税抜単価を使います。")).toBeNull()
    expect(screen.getByRole("textbox", { name: "数量" })).toBeTruthy()

    await user.selectOptions(screen.getByRole("combobox", { name: "品名" }), "2")
    await user.selectOptions(screen.getByRole("combobox", { name: "保管場所" }), "3")
    await user.selectOptions(screen.getByRole("combobox", { name: "部署" }), "1")
    await user.type(screen.getByRole("textbox", { name: "数量" }), "2")
    await user.click(screen.getByRole("button", { name: "保存" }))

    const posted = api.mock.calls.find((call) => call[0] === "/movements" && call[1]?.method === "POST")
    expect(posted?.[1].body.kind).toBe("outbound")
    expect(posted?.[1].body.lines[0].unit_price).toBeUndefined()
    expect(posted?.[1].body.lines[0].quantity).toBe("2")
  })

  it("空にすると入力と下書きが消えて青い帯を出す", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("button", { name: "保存" })
    await user.selectOptions(screen.getByRole("combobox", { name: "品名" }), "2")
    await user.selectOptions(screen.getByRole("combobox", { name: "保管場所" }), "3")
    await user.type(screen.getByRole("textbox", { name: "数量" }), "2")
    await user.click(screen.getByRole("button", { name: "空にする" }))

    const flash = screen.getByRole("button", { name: "入力を空にしました" })
    expect(flash.className).toContain("flash-bar--delete")
    expect((screen.getByRole("combobox", { name: "品名" }) as HTMLSelectElement).value).toBe("")
    expect((screen.getByRole("combobox", { name: "保管場所" }) as HTMLSelectElement).value).toBe("3")
    expect((screen.getByRole("textbox", { name: "数量" }) as HTMLInputElement).value).toBe("")
    expect(JSON.parse(localStorage.getItem("dsk-stockers.drafts") ?? "{}")).toEqual({})
  })

  it("トラブル記録は1物品で送り、単価欄と行追加は出さない", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("button", { name: "保存" })
    await user.selectOptions(screen.getByRole("combobox", { name: "種類" }), "trouble")

    expect(await screen.findByRole("combobox", { name: "内容" })).toBeTruthy()
    expect(screen.queryByRole("combobox", { name: "納品トラブル（任意）" })).toBeNull()
    expect(screen.queryByRole("button", { name: "+ 行追加" })).toBeNull()
    expect(screen.queryByRole("textbox", { name: "税抜単価（任意）" })).toBeNull()
    await user.click(screen.getByRole("button", { name: "ヒント" }))
    expect(screen.getByText("在庫数は変わりません。税抜単価は物品の単価を記録に写します。")).toBeTruthy()

    await user.selectOptions(screen.getByRole("combobox", { name: "内容" }), "defect")
    await user.selectOptions(screen.getByRole("combobox", { name: "品名" }), "2")
    await user.type(screen.getByRole("textbox", { name: "数量" }), "2")
    await user.type(screen.getByRole("textbox", { name: "備考（任意）" }), "箱が潰れていた")
    expect(screen.queryByText("在庫数は変わりません。記録する税抜単価は 120 円です。")).toBeNull()
    await user.click(screen.getByRole("button", { name: "保存" }))

    expect(api).toHaveBeenCalledWith(
      "/movements",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          kind: "trouble",
          trouble_reason: "defect",
          note: "箱が潰れていた",
          lines: [expect.objectContaining({ item_id: "2", storage_location_id: "3", quantity: "2" })],
        }),
      }),
    )
    const posted = api.mock.calls.find((call) => call[0] === "/movements" && call[1]?.method === "POST")
    expect(posted?.[1].body.lines[0].unit_price).toBeUndefined()
  })

  it("サイドバーの移動で種類をその画面に合わせる", async () => {
    const user = userEvent.setup()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MessageBoxProvider>
          <MemoryRouter initialEntries={["/inbound"]}>
            <Link to="/inbound">入庫へ</Link>
            <Link to="/outbound">出庫へ</Link>
            <Routes>
              <Route path="/inbound" element={<MovementPage kind="inbound" />} />
              <Route path="/outbound" element={<MovementPage kind="outbound" />} />
            </Routes>
          </MemoryRouter>
          </MessageBoxProvider>
        </FlashProvider>
      </QueryClientProvider>,
    )

    const kind = await screen.findByRole("combobox", { name: "種類" })
    expect((kind as HTMLSelectElement).value).toBe("inbound")
    await user.selectOptions(kind, "warehouse_return")
    await user.click(screen.getByRole("link", { name: "出庫へ" }))
    expect((await screen.findByRole("combobox", { name: "種類" }) as HTMLSelectElement).value).toBe("outbound")
    await user.click(screen.getByRole("link", { name: "入庫へ" }))
    expect((await screen.findByRole("combobox", { name: "種類" }) as HTMLSelectElement).value).toBe("inbound")
  })

  it("発注点の通知の下書きを、入庫の入力済み状態で開く", async () => {
    writeMovementDraft(
      {
        email: "owner@example.com",
        login_id: null,
        display_name: null,
        role: "admin",
        company_code: "company01",
        department_ids: [],
      },
      "inbound",
      {
        path: "/inbound",
        updatedAt: Date.now(),
        recordKind: "inbound",
        occurredOn: todayInTokyo(),
        staffMemberId: "",
        supplierName: "",
        troubleReason: "",
        note: "",
        barcode: "TEBUKURO",
        lines: [
          {
            itemId: "2",
            storageLocationId: "3",
            quantity: "",
            unitPrice: "",
            departmentId: "",
            purposeId: "",
          },
        ],
      },
    )
    renderPage()
    expect((await screen.findByRole("combobox", { name: "種類" }) as HTMLSelectElement).value).toBe("inbound")
    expect(screen.getByRole("button", { name: formatDisplayDate(todayInTokyo()) })).toBeTruthy()
    expect((screen.getByRole("textbox", { name: "バーコード（空欄可）" }) as HTMLInputElement).value).toBe("TEBUKURO")
    expect((screen.getByRole("combobox", { name: "品名" }) as HTMLSelectElement).value).toBe("2")
    expect((screen.getByRole("combobox", { name: "保管場所" }) as HTMLSelectElement).value).toBe("3")
    expect((screen.getByRole("textbox", { name: "数量" }) as HTMLInputElement).value).toBe("")
    expect((screen.getByRole("textbox", { name: "税抜単価（任意）" }) as HTMLInputElement).value).toBe("")
    expect((screen.getByRole("combobox", { name: "職員（任意）" }) as HTMLSelectElement).value).toBe("")
    expect((screen.getByRole("textbox", { name: "仕入先（任意）" }) as HTMLInputElement).value).toBe("")
  })

  it("登録済みバーコードを読むと品名を入れ、同じ物品なら数量を足す", async () => {
    const user = userEvent.setup()
    renderPage()
    const barcode = await screen.findByRole("textbox", { name: "バーコード（空欄可）" })
    await user.type(barcode, "TEBUKURO")
    await user.keyboard("{Enter}")
    expect((screen.getByRole("combobox", { name: "品名" }) as HTMLSelectElement).value).toBe("2")
    expect((screen.getByRole("textbox", { name: "数量" }) as HTMLInputElement).value).toBe("1")

    await user.clear(barcode)
    await user.type(barcode, "TEBUKURO")
    await user.keyboard("{Enter}")
    expect((screen.getByRole("textbox", { name: "数量" }) as HTMLInputElement).value).toBe("2")
  })

  it("別の物品のバーコードでは確認してから切り替える", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("combobox", { name: "品名" })
    await user.selectOptions(screen.getByRole("combobox", { name: "品名" }), "2")
    const barcode = screen.getByRole("textbox", { name: "バーコード（空欄可）" })
    await user.type(barcode, "MASK01")
    await user.keyboard("{Enter}")
    expect(await screen.findByText("読み取ったバーコードは別の物品です。切り替えてよろしいですか？")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "はい" }))
    expect((screen.getByRole("combobox", { name: "品名" }) as HTMLSelectElement).value).toBe("4")
    expect((screen.getByRole("textbox", { name: "数量" }) as HTMLInputElement).value).toBe("1")
  })

  it("未登録バーコードは担当者なら物品登録へ進む", async () => {
    const user = userEvent.setup()
    renderPage()
    const barcode = await screen.findByRole("textbox", { name: "バーコード（空欄可）" })
    await user.type(barcode, "NEWCODE")
    await user.keyboard("{Enter}")
    expect(await screen.findByText("物品登録")).toBeTruthy()
  })

  it("未登録バーコードは記録者なら依頼へ切り替わる", async () => {
    const user = userEvent.setup()
    role = "recorder"
    renderPage("outbound")
    const barcode = await screen.findByRole("textbox", { name: "バーコード（空欄可）" })
    await user.type(barcode, "NEWCODE")
    await user.keyboard("{Enter}")
    expect((await screen.findByRole("combobox", { name: "種類" }) as HTMLSelectElement).value).toBe("request")
    expect((screen.getByRole("combobox", { name: "要件" }) as HTMLSelectElement).value).toBe("unregistered_item")
    expect((screen.getByRole("textbox", { name: "バーコード（空欄可）" }) as HTMLInputElement).value).toBe("NEWCODE")
  })

  it("記録者は依頼を出せる", async () => {
    const user = userEvent.setup()
    role = "recorder"
    renderPage("outbound")
    await user.selectOptions(await screen.findByRole("combobox", { name: "種類" }), "request")
    await user.selectOptions(screen.getByRole("combobox", { name: "要件" }), "other")
    await user.type(screen.getByRole("textbox", { name: "内容（任意）" }), "箱が足りない")
    await user.click(screen.getByRole("button", { name: "依頼する" }))
    expect(api).toHaveBeenCalledWith(
      "/item_requests",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          kind: "other",
          body: "箱が足りない",
        }),
      }),
    )
    expect(await screen.findByText("依頼しました")).toBeTruthy()
  })
})
