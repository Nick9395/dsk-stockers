import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { formatDisplayDate, todayInTokyo } from "../../lib/tokyoDate"
import { FlashProvider } from "../shell/flash"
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

function detailValue(dialog: HTMLElement, label: string) {
  return within(dialog).getByText(label).nextElementSibling?.textContent
}

function renderPage(path = "/history") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
        </FlashProvider>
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
              tax_category: "標準",
              tax_rate: 10,
              tax_excluded_amount: 240,
              tax_amount: 24,
              tax_included_amount: 264,
              supplier_name: "山田商店",
              note: null,
              recorded_by_name: "記録者",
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
              tax_category: null,
              tax_rate: null,
              tax_excluded_amount: null,
              tax_amount: null,
              tax_included_amount: null,
              supplier_name: null,
              note: null,
              recorded_by_name: null,
              balance: null,
              can_delete: false,
              deleted_by_name: "契約者",
              deleted_kind: "outbound",
            },
            {
              entry_type: "movement",
              id: 9,
              kind: "trouble",
              occurred_on: "2026-12-03",
              item_name: "手袋",
              unit: "個",
              quantity: "3",
              storage_location_name: null,
              department_name: null,
              purpose_name: null,
              staff_member_name: null,
              trouble_reason: "defect",
              reduced_quantity: "1",
              can_reduce: true,
              unit_price: null,
              tax_category: null,
              tax_rate: null,
              tax_excluded_amount: null,
              tax_amount: null,
              tax_included_amount: null,
              supplier_name: null,
              note: "破れ",
              recorded_by_name: "記録者",
              balance: null,
              can_delete: false,
              deleted_by_name: null,
            },
            {
              entry_type: "movement",
              id: 4,
              kind: "stock_reduction",
              occurred_on: "2026-12-04",
              item_name: "手袋",
              unit: "個",
              quantity: "1",
              storage_location_name: "倉庫南",
              department_name: null,
              purpose_name: null,
              staff_member_name: "出してはいけない",
              trouble_reason: "defect",
              reduced_quantity: null,
              can_reduce: false,
              unit_price: null,
              tax_category: null,
              tax_rate: null,
              tax_excluded_amount: null,
              tax_amount: null,
              tax_included_amount: null,
              supplier_name: "出してはいけない",
              note: "",
              recorded_by_name: "記録者",
              balance: "8",
              can_delete: false,
              deleted_by_name: null,
            },
            {
              entry_type: "movement",
              id: 5,
              kind: "outbound",
              occurred_on: "2026-12-05",
              item_name: "手袋",
              unit: "箱",
              quantity: "4",
              storage_location_name: "倉庫南",
              department_name: "南病棟",
              purpose_name: null,
              staff_member_name: null,
              unit_price: 110,
              tax_category: "標準",
              tax_rate: 10,
              tax_excluded_amount: 400,
              tax_amount: 40,
              tax_included_amount: 440,
              supplier_name: "出してはいけない",
              note: "出してはいけない",
              recorded_by_name: "記録者",
              balance: "6",
              can_reduce: false,
              reduced_quantity: null,
              trouble_reason: null,
              can_delete: false,
              deleted_by_name: null,
            },
            {
              entry_type: "movement",
              id: 6,
              kind: "warehouse_return",
              occurred_on: "2026-12-06",
              item_name: "手袋",
              unit: "箱",
              quantity: "1",
              storage_location_name: "倉庫南",
              department_name: "南病棟",
              purpose_name: "日常",
              staff_member_name: null,
              unit_price: 110,
              tax_category: "軽減",
              tax_rate: 8,
              tax_excluded_amount: 100,
              tax_amount: 8,
              tax_included_amount: 108,
              supplier_name: "出してはいけない",
              note: null,
              recorded_by_name: "記録者",
              balance: "7",
              can_reduce: false,
              reduced_quantity: null,
              trouble_reason: null,
              can_delete: false,
              deleted_by_name: null,
            },
            {
              entry_type: "movement",
              id: 7,
              kind: "trouble",
              occurred_on: "2026-12-08",
              item_name: "手袋",
              unit: "個",
              quantity: "2",
              storage_location_name: null,
              department_name: null,
              purpose_name: null,
              staff_member_name: null,
              trouble_reason: "shortage",
              reduced_quantity: "9",
              can_reduce: false,
              unit_price: null,
              tax_category: null,
              tax_rate: null,
              tax_excluded_amount: null,
              tax_amount: null,
              tax_included_amount: null,
              supplier_name: null,
              note: "届いていない",
              recorded_by_name: "記録者",
              balance: null,
              can_delete: false,
              deleted_by_name: null,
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
    const text = document.body.textContent?.replaceAll("\u200b", "")
    expect(text).toContain(formatDisplayDate("2026-12-01"))
    expect(text).not.toContain("2026年12月1日")
  })

  it("不良品のトラブル記録から在庫を減らすへ移動できる", async () => {
    renderPage()
    const links = await screen.findAllByRole("link", { name: "減らす" })
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/movements/9/reduce", "/movements/9/reduce"])
    expect(screen.queryByText(/減らした数量/)).toBeNull()
    expect(screen.getAllByText("トラブル記録（不良品）").length).toBeGreaterThan(0)
    const cards = document.querySelector(".history-cards")
    const trouble = [...(cards?.querySelectorAll(":scope > li") ?? [])].find((card) => card.querySelector(".history-card__kind")?.textContent === "トラブル")
    expect(trouble?.querySelector(".history-card__kind")?.textContent).toBe("トラブル")
    expect(trouble?.querySelector(".history-card__item")?.textContent).toBe("手袋")
    expect(trouble?.querySelector(".history-card__quantity")?.textContent).toBe("3個")
    expect(trouble?.textContent).not.toContain("トラブル記録")
  })

  it("記録するは一覧の下にあり、選ばれている列の矢印だけ向きが変わる", async () => {
    const user = userEvent.setup()
    renderPage()
    const dateHeader = await screen.findByRole("columnheader", { name: "日付▼" })
    const dateButton = within(dateHeader).getByRole("button")
    expect(dateButton.className).toContain("is-sorted")
    expect(dateButton.querySelector(".history-sort-mark")?.textContent).toBe("▼")
    expect(screen.queryByText("日付の新しい順")).toBeNull()
    expect(screen.queryByText("絞り込み")).toBeNull()
    const kind = screen.getByRole("combobox", { name: "種類:" })
    expect(within(kind).getByRole("option", { name: "すべて" })).toBeTruthy()
    expect(within(kind).queryByRole("option", { name: "種類: すべて" })).toBeNull()
    const quantityHeader = screen.getByRole("columnheader", { name: "数量▼" })
    expect(within(quantityHeader).getByRole("button").className).not.toContain("is-sorted")
    expect(screen.getByRole("columnheader", { name: "金額▼" })).toBeTruthy()
    expect(screen.getByRole("columnheader", { name: "残り▼" })).toBeTruthy()
    const record = screen.getByRole("link", { name: "記録する" })
    const dashboard = screen.getByRole("link", { name: "ダッシュボード" })
    const table = screen.getByRole("table")
    expect(record.getAttribute("href")).toBe("/inbound")
    expect(dashboard.getAttribute("href")).toBe("/home")
    expect(table.compareDocumentPosition(record) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(record.compareDocumentPosition(dashboard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await user.click(within(quantityHeader).getByRole("button"))
    const sortedQuantity = screen.getByRole("columnheader", { name: "数量▲" })
    expect(within(sortedQuantity).getByRole("button").className).toContain("is-sorted")
    expect(within(screen.getByRole("columnheader", { name: "日付▼" })).getByRole("button").className).not.toContain("is-sorted")
  })

  it("列順は数量の次が残りで、行を開くとその種類の項目だけを出す", async () => {
    const user = userEvent.setup()
    renderPage()
    const headers = await screen.findAllByRole("columnheader")
    expect(headers.map((header) => header.textContent?.replace(/[▲▼]/g, ""))).toEqual([
      "日付",
      "種類",
      "品名",
      "数量",
      "残り",
      "保管場所",
      "部署",
      "単価",
      "金額",
      "操作",
    ])
    expect(screen.queryByText("減らした数量")).toBeNull()

    const inbound = (await screen.findAllByRole("row")).find((row) => row.textContent?.includes("入庫"))
    await user.click(inbound!)
    const inboundDetail = await screen.findByRole("dialog", { name: "記録の詳細" })
    expect(detailValue(inboundDetail, "仕入先")).toBe("山田商店")
    expect(detailValue(inboundDetail, "職員")).toBe("")
    expect(detailValue(inboundDetail, "単価")).toBe("132円")
    expect(detailValue(inboundDetail, "税区分")).toBe("標準")
    expect(detailValue(inboundDetail, "税率")).toBe("10%")
    expect(detailValue(inboundDetail, "税抜金額")).toBe("240円")
    expect(detailValue(inboundDetail, "消費税")).toBe("24円")
    expect(detailValue(inboundDetail, "税込金額")).toBe("264円")
    expect(detailValue(inboundDetail, "記録した人")).toBe("記録者")
    expect(within(inboundDetail).queryByText("用途")).toBeNull()
    expect(within(inboundDetail).queryByText("部署")).toBeNull()
    expect(within(inboundDetail).queryByText("備考")).toBeNull()
    expect(screen.getByRole("combobox", { name: "種類:" })).toBeTruthy()

    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).toBeNull()

    const deletion = screen.getAllByRole("row").find((row) => row.textContent?.includes("2026") && row.textContent?.includes("削除"))
    await user.click(deletion!)
    const deletionDetail = await screen.findByRole("dialog", { name: "削除の詳細" })
    expect(detailValue(deletionDetail, "削除日")).toBe(formatDisplayDate("2026-12-02"))
    expect(detailValue(deletionDetail, "元の種類")).toBe("出庫")
    expect(detailValue(deletionDetail, "削除した人")).toBe("契約者")
    expect(within(deletionDetail).queryByText("保管場所")).toBeNull()
    expect(within(deletionDetail).queryByText("記録した人")).toBeNull()
    expect(within(deletionDetail).queryByText("税込金額")).toBeNull()

    fireEvent.mouseDown(document.querySelector(".history-detail")!)
    expect(screen.queryByRole("dialog")).toBeNull()

    const trouble = screen.getAllByRole("row").find((row) => row.textContent?.includes("トラブル記録（不良品）"))
    await user.click(trouble!)
    const troubleDetail = await screen.findByRole("dialog", { name: "記録の詳細" })
    expect(detailValue(troubleDetail, "備考")).toBe("破れ")
    expect(detailValue(troubleDetail, "仕入先")).toBe("")
    expect(detailValue(troubleDetail, "減らした数量")).toBe("1個")
    expect(within(troubleDetail).queryByText("残り")).toBeNull()
    expect(within(troubleDetail).queryByText("税込金額")).toBeNull()
    await user.click(within(troubleDetail).getByRole("button", { name: "閉じる" }))
    expect(screen.queryByRole("dialog")).toBeNull()

    const reduction = screen.getAllByRole("row").find((row) => row.textContent?.includes("在庫を減らす"))
    await user.click(reduction!)
    const reductionDetail = await screen.findByRole("dialog", { name: "記録の詳細" })
    expect(detailValue(reductionDetail, "残り")).toBe("8個")
    expect(detailValue(reductionDetail, "保管場所")).toBe("倉庫南")
    expect(detailValue(reductionDetail, "備考")).toBe("")
    expect(within(reductionDetail).queryByText("職員")).toBeNull()
    expect(within(reductionDetail).queryByText("仕入先")).toBeNull()
    expect(within(reductionDetail).queryByText("減らした数量")).toBeNull()
    await user.click(within(reductionDetail).getByRole("button", { name: "閉じる" }))

    await user.click(screen.getAllByRole("link", { name: "減らす" })[0])
    expect(screen.queryByRole("dialog")).toBeNull()

    const card = screen.getAllByRole("button").find((button) => button.classList.contains("history-card__body") && button.textContent?.includes("入庫"))
    await user.click(card!)
    expect(screen.getByRole("dialog", { name: "記録の詳細" })).toBeTruthy()
  })

  it("出庫と倉庫へもどすと個数不足は、それぞれの項目だけを詳細に出す", async () => {
    const user = userEvent.setup()
    renderPage()

    const outbound = (await screen.findAllByRole("row")).find((row) => row.textContent?.includes("出庫") && !row.textContent?.includes("倉庫へもどす"))
    await user.click(outbound!)
    const outboundDetail = await screen.findByRole("dialog", { name: "記録の詳細" })
    expect(detailValue(outboundDetail, "部署")).toBe("南病棟")
    expect(detailValue(outboundDetail, "用途")).toBe("")
    expect(detailValue(outboundDetail, "税区分")).toBe("標準")
    expect(within(outboundDetail).queryByText("仕入先")).toBeNull()
    expect(within(outboundDetail).queryByText("備考")).toBeNull()
    expect(within(outboundDetail).queryByText("出してはいけない")).toBeNull()
    await user.click(within(outboundDetail).getByRole("button", { name: "閉じる" }))

    const returned = screen.getAllByRole("row").find((row) => row.textContent?.includes("倉庫へもどす"))
    await user.click(returned!)
    const returnDetail = await screen.findByRole("dialog", { name: "記録の詳細" })
    expect(detailValue(returnDetail, "部署")).toBe("南病棟")
    expect(detailValue(returnDetail, "税区分")).toBe("軽減")
    expect(detailValue(returnDetail, "税率")).toBe("8%")
    expect(detailValue(returnDetail, "税抜金額")).toBe("100円")
    expect(detailValue(returnDetail, "消費税")).toBe("8円")
    expect(detailValue(returnDetail, "税込金額")).toBe("108円")
    expect(within(returnDetail).queryByText("用途")).toBeNull()
    expect(within(returnDetail).queryByText("仕入先")).toBeNull()
    expect(within(returnDetail).queryByText("日常")).toBeNull()
    await user.click(within(returnDetail).getByRole("button", { name: "閉じる" }))

    const shortage = screen.getAllByRole("row").find((row) => row.textContent?.includes("個数不足"))
    await user.click(shortage!)
    const shortageDetail = await screen.findByRole("dialog", { name: "記録の詳細" })
    expect(detailValue(shortageDetail, "種類")).toBe("トラブル記録（個数不足）")
    expect(detailValue(shortageDetail, "備考")).toBe("届いていない")
    expect(within(shortageDetail).queryByText("減らした数量")).toBeNull()
    expect(within(shortageDetail).queryByText("残り")).toBeNull()
    expect(within(shortageDetail).queryByText("税込金額")).toBeNull()
  })

  it("日付は種類の左にあり、指定した日を履歴の条件にする", async () => {
    const user = userEvent.setup()
    renderPage()
    const date = await screen.findByRole("button", { name: "日付を選択" })
    const kind = screen.getByRole("combobox", { name: "種類:" })
    expect(date.compareDocumentPosition(kind) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await user.click(date)
    await user.click(screen.getByRole("button", { name: "今日" }))
    await waitFor(() => {
      expect(api.mock.calls.some((call) => String(call[0]).includes(`occurred_on=${todayInTokyo()}`))).toBe(true)
    })
  })

  it("記録がないときの文言を、絞り込みの有無で分ける", async () => {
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
      if (path.startsWith("/movements/history")) return { entries: [] }
      throw new Error(path)
    })
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText("記録がまだありません")).toBeTruthy()

    await user.click(screen.getByRole("button", { name: "日付を選択" }))
    await user.click(screen.getByRole("button", { name: "今日" }))
    expect(await screen.findByText("該当する記録がありません")).toBeTruthy()
    expect(screen.queryByText("記録がまだありません")).toBeNull()

    await user.click(screen.getByRole("button", { name: formatDisplayDate(todayInTokyo()) }))
    await user.click(screen.getByRole("button", { name: "指定しない" }))
    expect(await screen.findByText("記録がまだありません")).toBeTruthy()
    await user.selectOptions(screen.getByRole("combobox", { name: "種類:" }), "inbound")
    expect(await screen.findByText("該当する記録がありません")).toBeTruthy()
  })

  it("アドレスの日付を履歴の条件にする", async () => {
    renderPage("/history?occurred_on=2026-08-20")
    await waitFor(() => {
      expect(api.mock.calls.some((call) => String(call[0]).includes("occurred_on=2026-08-20"))).toBe(true)
    })
    expect(screen.getByRole("button", { name: formatDisplayDate("2026-08-20") }).textContent).toBe(formatDisplayDate("2026-08-20"))
  })

  it("削除できる記録は確認のあと削除する", async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true)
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
      if (path === "/departments") return { departments: [] }
      if (path === "/storage_locations") return { storage_locations: [] }
      if (path === "/movements/1" && options?.method === "DELETE") return undefined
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
              tax_category: "標準",
              tax_rate: 10,
              tax_excluded_amount: 240,
              tax_amount: 24,
              tax_included_amount: 264,
              supplier_name: "山田商店",
              note: null,
              recorded_by_name: "記録者",
              balance: "2",
              can_delete: true,
              can_reduce: false,
              deleted_by_name: null,
            },
          ],
        }
      }
      throw new Error(path)
    })
    renderPage()
    const table = await screen.findByRole("table")
    await user.click(within(table).getByRole("button", { name: "削除" }))
    expect(confirm).toHaveBeenCalledWith("この記録を削除します。")
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/movements/1", { method: "DELETE" })
    })
    confirm.mockRestore()
  })
})
