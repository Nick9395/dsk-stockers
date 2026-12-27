import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readMovementDraft, writeMovementDraft } from "../masters/draft"
import { AppShell } from "./AppShell"
import { FlashProvider } from "./flash"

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

const owner = {
  email: "owner@example.com",
  login_id: null,
  display_name: "契約者",
  role: "admin" as const,
  company_code: "company01",
  department_ids: [],
}

function renderShell(path = "/home") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route element={children}>
                <Route path="/home" element={<p>作業画面</p>} />
              </Route>
              <Route path="/login" element={<p>ログイン画面</p>} />
              <Route path="/" element={<p>トップ</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<AppShell />, { wrapper: Wrapper })
}

describe("作業画面の出入り", () => {
  beforeEach(() => {
    localStorage.clear()
    api.mockImplementation(async (path: string) => {
      if (path === "/me") throw new Error("未ログイン")
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("未ログインでは作業画面へ入れず、ログインへ送る", async () => {
    renderShell()
    expect(await screen.findByText("ログイン画面")).toBeTruthy()
    expect(screen.queryByText("作業画面")).toBeNull()
  })

  it("ログアウトすると下書きを消してトップへもどる", async () => {
    const user = userEvent.setup()
    api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/me") return { user: owner }
      if (path === "/session" && options?.method === "DELETE") return undefined
      throw new Error(path)
    })
    writeMovementDraft(owner, "inbound", {
      path: "/inbound",
      updatedAt: 1,
      recordKind: "inbound",
      occurredOn: "2026-12-28",
      staffMemberId: "",
      supplierName: "",
      troubleReason: "",
      note: "",
      barcode: "",
      lines: [],
    })
    renderShell()
    expect(await screen.findByText("作業画面")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "契約者" }))
    await user.click(screen.getByRole("menuitem", { name: "ログアウト" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/session", { method: "DELETE" })
    })
    expect(await screen.findByText("トップ")).toBeTruthy()
    expect(readMovementDraft(owner, "inbound")).toBeNull()
  })
})
