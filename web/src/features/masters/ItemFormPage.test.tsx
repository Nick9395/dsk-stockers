import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { emptyItemForm, writeItemDraft } from "./draft"
import { FlashProvider } from "../shell/flash"
import { MessageBoxProvider } from "../shell/messageBox"
import { ItemFormPage } from "./ItemFormPage"
import type { CurrentUser } from "../../lib/api"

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

function renderPage(path = "/items/new") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MessageBoxProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/items/new" element={children} />
              <Route path="/items/:itemId" element={children} />
              <Route path="/items" element={<p>物品一覧</p>} />
              <Route path="/inbound" element={<p>入庫画面</p>} />
              <Route path="/home" element={<p>ダッシュボード</p>} />
            </Routes>
          </MemoryRouter>
          </MessageBoxProvider>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<ItemFormPage />, { wrapper: Wrapper })
}

describe("物品の税抜単価", () => {
  beforeEach(() => {
    localStorage.clear()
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
        return { tax_rate_names: [{ id: 7, name: "標準", rates: [{ id: 1, rate: 10, effective_on: "2019-10-01" }] }] }
      }
      if (path.startsWith("/tax_quote")) return { included_unit_price: 132, rate: 10, tax_rate_name: "標準" }
      if (path === "/items") return { item: { id: 1 } }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("選んだ税率名と税抜単価を送り、税込単価はサーバーの見積もりを表示する", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole("button", { name: "登録" })

    await user.type(screen.getByRole("textbox", { name: "品名" }), "手袋")
    await user.type(screen.getByRole("textbox", { name: "単位" }), "箱")
    await user.selectOptions(screen.getByRole("combobox", { name: "税区分" }), "7")
    await user.type(screen.getByRole("textbox", { name: "税抜単価（空欄可）" }), "120")
    expect(await screen.findByText("単価（税込）は 132 円です。")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "登録" }))

    expect(api).toHaveBeenCalledWith(
      "/items",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          name: "手袋",
          tax_rate_name_id: "7",
          unit_price: "120",
        }),
      }),
    )
  })

  it("同じアカウントの下書きだけをフォームへ戻す", async () => {
    const owner: CurrentUser["user"] = {
      email: "owner@example.com",
      login_id: null,
      display_name: null,
      role: "admin",
      company_code: "company01",
      department_ids: [],
    }
    const other: CurrentUser["user"] = {
      email: null,
      login_id: "ward0001",
      display_name: null,
      role: "recorder",
      company_code: "company01",
      department_ids: [],
    }
    writeItemDraft(owner, {
      id: null,
      path: "/items/new",
      updatedAt: 10,
      values: { ...emptyItemForm(), name: "手袋", unit: "箱" },
    })
    writeItemDraft(other, {
      id: null,
      path: "/items/new",
      updatedAt: 20,
      values: { ...emptyItemForm(), name: "マスク", unit: "枚" },
    })

    renderPage()

    expect(await screen.findByDisplayValue("手袋")).toBeTruthy()
    expect((screen.getByRole("textbox", { name: "単位" }) as HTMLInputElement).value).toBe("箱")
    expect(screen.queryByDisplayValue("マスク")).toBeNull()
  })
})

describe("物品のバーコード", () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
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
        return { tax_rate_names: [{ id: 7, name: "標準", rates: [{ id: 1, rate: 10, effective_on: "2019-10-01" }] }] }
      }
      if (path.startsWith("/tax_quote")) return { included_unit_price: 132, rate: 10, tax_rate_name: "標準" }
      if (path === "/item_requests/9") {
        return {
          item_request: {
            id: 9,
            kind: "unregistered_item",
            kind_label: "未登録物品の登録依頼",
            requested_on: "2026-12-20",
            body: "",
            barcode: "4901234567890",
            item_id: null,
            item_name: null,
            staff_member_id: null,
            staff_member_name: null,
            requester_name: "ward0001",
            status: "open",
            withdrawal_on: null,
            withdrawal_reason: "",
          },
        }
      }
      if (path === "/items" && options?.method === "POST") return { item: { id: 8, barcode: "NEWCODE" } }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("依頼から開くとバーコードを入れ、違う値で保存するときは確認する", async () => {
    const user = userEvent.setup()
    renderPage("/items/new?request=9&barcode=4901234567890")
    expect(await screen.findByDisplayValue("4901234567890")).toBeTruthy()
    await user.type(screen.getByRole("textbox", { name: "品名" }), "手袋")
    await user.type(screen.getByRole("textbox", { name: "単位" }), "箱")
    await user.selectOptions(screen.getByRole("combobox", { name: "税区分" }), "7")
    await user.clear(screen.getByRole("textbox", { name: "バーコード（空欄可）" }))
    await user.type(screen.getByRole("textbox", { name: "バーコード（空欄可）" }), "OTHERCODE")
    await user.click(screen.getByRole("button", { name: "登録" }))
    expect(await screen.findByText("登録依頼されたバーコードと異なります。このまま保存しますか？ 未登録物品の登録依頼の通知は残ります。")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "はい" }))
    expect(api).toHaveBeenCalledWith(
      "/items",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({ barcode: "OTHERCODE" }),
      }),
    )
    expect(await screen.findByText("ダッシュボード")).toBeTruthy()
  })

  it("入出庫から来た登録は、保存後に入庫へ戻る", async () => {
    const user = userEvent.setup()
    renderPage("/items/new?barcode=NEWCODE&returnTo=/inbound")
    expect(await screen.findByDisplayValue("NEWCODE")).toBeTruthy()
    await user.type(screen.getByRole("textbox", { name: "品名" }), "手袋")
    await user.type(screen.getByRole("textbox", { name: "単位" }), "箱")
    await user.selectOptions(screen.getByRole("combobox", { name: "税区分" }), "7")
    await user.click(screen.getByRole("button", { name: "登録" }))
    expect(await screen.findByText("入庫画面")).toBeTruthy()
    expect(sessionStorage.getItem("dsk-scan-item")).toBe("8")
  })
})
