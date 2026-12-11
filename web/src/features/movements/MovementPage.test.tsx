import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { Link, MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { CurrentUser } from "../../lib/api"
import { FlashProvider } from "../shell/flash"
import { MovementPage } from "./MovementPage"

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

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={["/inbound"]}>
            <Routes>
              <Route path="/inbound" element={children} />
              <Route path="/home" element={<p>ダッシュボード</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<MovementPage kind="inbound" />, { wrapper: Wrapper })
}

describe("入庫の複数行", () => {
  beforeEach(() => {
    localStorage.clear()
    role = "admin"
    api.mockImplementation(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === "/me") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: null,
            role,
            company_code: "company01",
            department_ids: [],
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
      if (path.startsWith("/movements/context")) {
        return { recent: [], current_quantity: "0", return_quote: null }
      }
      if (path.startsWith("/stock")) return { quantity: "0" }
      if (path.startsWith("/tax_quote")) {
        const price = new URLSearchParams(path.split("?")[1]).get("unit_price")
        return { included_unit_price: price === "200" ? 220 : 132, rate: 10, tax_rate_name: "標準" }
      }
      if (path === "/movements" && options?.method === "POST") return { movements: [], warnings: [] }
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
    expect(screen.queryByRole("button", { name: "記録する" })).toBeNull()
  })

  it("1行を記録し、行追加は出さない", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("button", { name: "記録する" })
    expect(screen.queryByRole("button", { name: "+ 行追加" })).toBeNull()
    expect(screen.queryByText("1行目")).toBeNull()

    await user.selectOptions(screen.getByRole("combobox", { name: "物品" }), "2")
    await user.selectOptions(screen.getByRole("combobox", { name: "保管場所" }), "3")
    await user.type(screen.getByRole("textbox", { name: "数量" }), "2")
    await user.click(screen.getByRole("button", { name: "記録する" }))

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

  it("税込単価はサーバーの見積もりを表示し、送る単価は税抜のまま", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("button", { name: "記録する" })

    await user.selectOptions(screen.getByRole("combobox", { name: /^物品/ }), "2")
    expect(await screen.findByText("単価（税込）は 132 円です。")).toBeTruthy()
    await user.type(screen.getByRole("textbox", { name: "税抜単価（任意）" }), "200")
    expect(await screen.findByText("単価（税込）は 220 円です。")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "記録する" }))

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

  it("トラブル記録は1物品で送り、単価欄と行追加は出さない", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("button", { name: "記録する" })
    await user.selectOptions(screen.getByRole("combobox", { name: "種類" }), "trouble")

    expect(await screen.findByRole("combobox", { name: "内容" })).toBeTruthy()
    expect(screen.queryByRole("combobox", { name: "納品トラブル（任意）" })).toBeNull()
    expect(screen.queryByRole("button", { name: "+ 行追加" })).toBeNull()
    expect(screen.queryByRole("textbox", { name: "税抜単価（任意）" })).toBeNull()
    expect(screen.getByText("在庫数は変わりません。税抜単価は物品の単価を記録に写します。")).toBeTruthy()

    await user.selectOptions(screen.getByRole("combobox", { name: "内容" }), "defect")
    await user.selectOptions(screen.getByRole("combobox", { name: "物品" }), "2")
    await user.type(screen.getByRole("textbox", { name: "数量" }), "2")
    await user.type(screen.getByRole("textbox", { name: "備考（任意）" }), "箱が潰れていた")
    expect(screen.getByText("在庫数は変わりません。記録する税抜単価は 120 円です。")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "記録する" }))

    expect(api).toHaveBeenCalledWith(
      "/movements",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          kind: "trouble",
          trouble_reason: "defect",
          note: "箱が潰れていた",
          lines: [expect.objectContaining({ item_id: "2", storage_location_id: "", quantity: "2" })],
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
          <MemoryRouter initialEntries={["/inbound"]}>
            <Link to="/inbound">入庫へ</Link>
            <Link to="/outbound">出庫へ</Link>
            <Routes>
              <Route path="/inbound" element={<MovementPage kind="inbound" />} />
              <Route path="/outbound" element={<MovementPage kind="outbound" />} />
            </Routes>
          </MemoryRouter>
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
})
