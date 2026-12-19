import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { FlashProvider } from "../shell/flash"
import { ItemImportPage } from "./ItemImportPage"

const api = vi.hoisted(() => vi.fn())
const apiForm = vi.hoisted(() => vi.fn())
const apiBlob = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", () => ({ api, apiForm, apiBlob }))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={["/items/import"]}>
            <Routes>
              <Route path="/items/import" element={children} />
              <Route path="/items" element={<p>物品一覧</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<ItemImportPage />, { wrapper: Wrapper })
}

describe("物品のインポート", () => {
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
      throw new Error(path)
    })
    apiForm.mockReset()
    apiBlob.mockReset()
    apiBlob.mockResolvedValue(new Blob(["template"]))
    URL.createObjectURL = vi.fn(() => "blob:template")
    URL.revokeObjectURL = vi.fn()
    HTMLAnchorElement.prototype.click = vi.fn()
  })

  it("ExcelかCSVを選び、取り込めた件数を物品一覧で出す", async () => {
    const user = userEvent.setup()
    apiForm.mockResolvedValue({ imported_count: 2 })
    renderPage()

    expect(await screen.findByRole("heading", { name: "様式ダウンロード" })).toBeTruthy()
    expect(screen.getByRole("heading", { name: "データ取り込み" })).toBeTruthy()
    expect(screen.queryByText("ExcelまたはCSVを使って、物品をまとめて登録します。様式をダウンロードしてデータを貼り付けてください。")).toBeNull()
    const hints = screen.getAllByRole("button", { name: "ヒント" })
    await user.click(hints[0])
    expect(screen.getByRole("tooltip").textContent).toBe("ExcelまたはCSVを使って、物品をまとめて登録します。様式をダウンロードしてデータを貼り付けてください。")
    await user.click(hints[1])
    expect(screen.getByRole("tooltip").textContent).toBe("ファイル選択を押してデータをコピペした様式を選び、取り込みボタンを押してください")
    expect(screen.getByText("ファイル未選択")).toBeTruthy()
    expect((screen.getByRole("button", { name: "取り込む" }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(screen.getByRole("button", { name: "Excel様式ダウンロード" }))
    expect(apiBlob).toHaveBeenCalledWith("/item_import_template?kind=xlsx")

    const input = screen.getByLabelText("ファイル選択")
    await user.upload(input, new File(["items"], "物品.csv", { type: "text/csv" }))
    expect(screen.getByText("物品.csv")).toBeTruthy()
    fireEvent.change(input, { target: { files: [new File(["old"], "物品.xls")] } })
    expect(screen.getByRole("alert").textContent).toContain(".xlsx または .csv を選んでください")
    expect(screen.queryByText("物品.xls")).toBeNull()

    await user.upload(input, new File(["items"], "物品.csv", { type: "text/csv" }))
    await user.click(screen.getByRole("button", { name: "取り込む" }))
    expect(await screen.findByText("物品一覧")).toBeTruthy()
    expect(screen.getByRole("button", { name: "2件の物品データを取り込みました" })).toBeTruthy()
    const body = apiForm.mock.calls[0][1] as FormData
    expect(body.get("file")).toBeInstanceOf(File)
  })
})
