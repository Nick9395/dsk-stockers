import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FlashProvider } from "../shell/flash"
import { LocationFormPage } from "./LocationFormPage"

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

function renderPage(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/storage-locations/new" element={children} />
              <Route path="/storage-locations/:locationId" element={children} />
              <Route path="/storage-locations" element={<p>保管場所一覧</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<LocationFormPage />, { wrapper: Wrapper })
}

describe("保管場所の登録と変更", () => {
  beforeEach(() => {
    localStorage.clear()
    api.mockImplementation(async (path: string, options?: { method?: string; body?: { name?: string } }) => {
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
      if (path === "/storage_locations" && options?.method === "POST") return { storage_location: { id: 3, name: options.body?.name } }
      if (path === "/storage_locations/1") {
        if (options?.method === "PATCH") return { storage_location: { id: 1, name: options.body?.name } }
        return { storage_location: { id: 1, name: "北倉庫" } }
      }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("新しい保管場所を登録する", async () => {
    const user = userEvent.setup()
    renderPage("/storage-locations/new")
    await user.type(await screen.findByLabelText("名称"), "東倉庫")
    await user.click(screen.getByRole("button", { name: "登録" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/storage_locations", { method: "POST", body: { name: "東倉庫" } })
    })
    expect(await screen.findByText("保管場所一覧")).toBeTruthy()
  })

  it("既存の保管場所を読み込み、名前を変えて保存する", async () => {
    const user = userEvent.setup()
    renderPage("/storage-locations/1")
    const name = await screen.findByLabelText("名称")
    expect((name as HTMLInputElement).value).toBe("北倉庫")
    await user.clear(name)
    await user.type(name, "第一倉庫")
    await user.click(screen.getByRole("button", { name: "保存" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/storage_locations/1", { method: "PATCH", body: { name: "第一倉庫" } })
    })
    expect(await screen.findByText("保管場所一覧")).toBeTruthy()
  })
})
