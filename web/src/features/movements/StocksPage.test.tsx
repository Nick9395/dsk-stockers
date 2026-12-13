import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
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
            },
            {
              item_id: 1,
              storage_location_id: 3,
              item_name: "ゴム手袋L",
              storage_location_name: "南倉庫",
              unit: "箱",
              quantity: "0",
              reorder_point: "5",
            },
            {
              item_id: 4,
              storage_location_id: 2,
              item_name: "単3電池",
              storage_location_name: "北倉庫",
              unit: "個",
              quantity: "0",
              reorder_point: null,
            },
          ],
        }
      }
      throw new Error(path)
    })
  })

  it("物品と保管場所ごとの残りを出し、発注点が空の行は空欄にする", async () => {
    renderPage()
    const table = await screen.findByRole("table")
    const headers = [...table.querySelectorAll("th")].map((cell) => cell.textContent)
    expect(headers).toEqual(["物品名", "保管場所", "残り", "発注点"])
    const body = [...table.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent))
    expect(body).toEqual([
      ["ゴム手袋L", "北倉庫", "5箱", "5箱"],
      ["", "南倉庫", "0箱", "5箱"],
      ["単3電池", "北倉庫", "0個", "未設定"],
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
  })
})
