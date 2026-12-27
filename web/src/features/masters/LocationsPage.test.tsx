import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LocationsPage } from "./LocationsPage"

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
  return render(<LocationsPage />, { wrapper: Wrapper })
}

describe("保管場所一覧", () => {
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
      if (path === "/storage_locations") {
        return {
          storage_locations: [
            { id: 1, name: "北倉庫" },
            { id: 2, name: "南倉庫" },
          ],
          active_count: 2,
        }
      }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("保管場所の名前を出し、変更画面へ進める", async () => {
    renderPage()
    const table = await screen.findByRole("table")
    expect(table.textContent).toContain("北倉庫")
    expect(table.textContent).toContain("南倉庫")
    expect(screen.getAllByRole("link", { name: "北倉庫" })[0]?.getAttribute("href")).toBe("/storage-locations/1")
    expect(screen.getByRole("link", { name: "保管場所を登録" }).getAttribute("href")).toBe("/storage-locations/new")
  })
})
