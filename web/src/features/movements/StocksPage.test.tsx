import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { formatDisplayDate } from "../../lib/tokyoDate"
import { StocksPage } from "./StocksPage"

const api = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", () => ({ api }))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    )
  }
  return render(<StocksPage />, { wrapper: Wrapper })
}

function headerLabels(table: HTMLElement) {
  return [...table.querySelectorAll("th")].map((cell) => {
    const copy = cell.cloneNode(true) as HTMLElement
    copy.querySelector("select")?.remove()
    return copy.textContent
  })
}

describe("在庫", () => {
  beforeEach(() => {
    api.mockImplementation(async (path: string) => {
      if (path === "/stocks") {
        return {
          stocks: [
            {
              item_id: 1,
              storage_location_id: 2,
              item_name: "ゴム手袋L",
              storage_location_name: "北倉庫",
              unit: "箱",
              quantity: "5",
              reorder_point: "5",
              last_occurred_on: "2026-12-10",
            },
            {
              item_id: 1,
              storage_location_id: 3,
              item_name: "ゴム手袋L",
              storage_location_name: "南倉庫",
              unit: "箱",
              quantity: "0",
              reorder_point: "5",
              last_occurred_on: "2026-12-20",
            },
            {
              item_id: 4,
              storage_location_id: 2,
              item_name: "単3電池",
              storage_location_name: "北倉庫",
              unit: "個",
              quantity: "0",
              reorder_point: null,
              last_occurred_on: null,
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

  it("物品と保管場所ごとの残りを出し、発注点が空の行は空欄にする", async () => {
    renderPage()
    const table = await screen.findByRole("table")
    expect(headerLabels(table)).toEqual(["品名", "保管場所", "残り", "発注点", "最終更新日"])
    const sort = within(table).getByRole("combobox", { name: "並べ替え" }) as HTMLSelectElement
    expect(sort.value).toBe("updated_desc")
    expect(sort.selectedOptions[0]?.textContent).toBe("新しい順")
    const body = [...table.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent))
    expect(body).toEqual([
      ["ゴム手袋L", "北倉庫", "5箱", "5箱", formatDisplayDate("2026-12-10")],
      ["", "南倉庫", "0箱", "5箱", formatDisplayDate("2026-12-20")],
      ["単3電池", "北倉庫", "0個", "未設定", ""],
    ])
    const bodyRows = [...table.querySelectorAll("tbody tr")]
    expect(bodyRows[0].classList.contains("is-group-start")).toBe(false)
    expect(bodyRows[1].classList.contains("is-group-start")).toBe(false)
    expect(bodyRows[2].classList.contains("is-group-start")).toBe(true)
    const cardItems = [...document.querySelectorAll(".stock-cards li")]
    expect(cardItems[0].querySelector(".stock-card__name")?.textContent).toBe("ゴム手袋L")
    expect(cardItems[0].querySelector(".stock-card__place")?.textContent).toBe("北倉庫")
    expect(cardItems[0].querySelector(".stock-card__amount--qty")?.textContent).toBe("残り5箱")
    expect(cardItems[0].querySelector(".stock-card__amount--point")?.textContent).toBe("発注点 5箱")
    expect(cardItems[1].querySelector(".stock-card__name")).toBeNull()
    expect(cardItems[1].querySelector(".stock-card__place")?.textContent).toBe("南倉庫")
    expect(cardItems[2].querySelector(".stock-card__name")?.textContent).toBe("単3電池")
    expect(cardItems[2].querySelector(".stock-card__place")?.textContent).toBe("北倉庫")
    expect(cardItems[2].querySelector(".stock-card__amount--qty")?.textContent).toBe("残り0個")
    expect(cardItems[2].querySelector(".stock-card__amount--point")?.textContent).toBe("発注点 未設定")
    expect(cardItems[0].classList.contains("is-group-start")).toBe(true)
    expect(cardItems[0].classList.contains("is-group-end")).toBe(false)
    expect(cardItems[1].classList.contains("is-group-start")).toBe(false)
    expect(cardItems[1].classList.contains("is-group-end")).toBe(true)
    expect(cardItems[2].classList.contains("is-group-start")).toBe(true)
    expect(cardItems[2].classList.contains("is-group-end")).toBe(true)
    expect(document.querySelector(".stock-cards")?.textContent).not.toContain("最終更新日")
    expect(document.querySelector(".stock-cards")?.textContent).not.toContain(formatDisplayDate("2026-12-20"))
  })

  it("古い順では記録のない物品を前に出し、物品の保管場所は離さない", async () => {
    const user = userEvent.setup()
    renderPage()
    const table = await screen.findByRole("table")
    await user.selectOptions(within(table).getByRole("combobox", { name: "並べ替え" }), "updated_asc")
    const body = [...table.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent))
    expect(body).toEqual([
      ["単3電池", "北倉庫", "0個", "未設定", ""],
      ["ゴム手袋L", "北倉庫", "5箱", "5箱", formatDisplayDate("2026-12-10")],
      ["", "南倉庫", "0箱", "5箱", formatDisplayDate("2026-12-20")],
    ])
    const cardItems = [...document.querySelectorAll(".stock-cards li")]
    expect(cardItems[0].querySelector(".stock-card__name")?.textContent).toBe("単3電池")
    expect(cardItems[1].querySelector(".stock-card__name")?.textContent).toBe("ゴム手袋L")
    expect(cardItems[2].querySelector(".stock-card__place")?.textContent).toBe("南倉庫")
  })

  it("昇順は品名順のまま、降順は物品の並びだけを逆にする", async () => {
    const user = userEvent.setup()
    renderPage()
    const table = await screen.findByRole("table")
    const sort = within(table).getByRole("combobox", { name: "並べ替え" })

    await user.selectOptions(sort, "name_asc")
    expect((sort as HTMLSelectElement).selectedOptions[0]?.textContent).toBe("昇順")
    expect([...table.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent))).toEqual([
      ["ゴム手袋L", "北倉庫", "5箱", "5箱", formatDisplayDate("2026-12-10")],
      ["", "南倉庫", "0箱", "5箱", formatDisplayDate("2026-12-20")],
      ["単3電池", "北倉庫", "0個", "未設定", ""],
    ])

    await user.selectOptions(sort, "name_desc")
    expect((sort as HTMLSelectElement).selectedOptions[0]?.textContent).toBe("降順")
    expect([...table.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent))).toEqual([
      ["単3電池", "北倉庫", "0個", "未設定", ""],
      ["ゴム手袋L", "北倉庫", "5箱", "5箱", formatDisplayDate("2026-12-10")],
      ["", "南倉庫", "0箱", "5箱", formatDisplayDate("2026-12-20")],
    ])
  })
})
