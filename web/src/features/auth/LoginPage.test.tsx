import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FlashProvider } from "../shell/flash"
import { LoginPage } from "./LoginPage"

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
              <Route path="/login" element={children} />
              <Route path="/login/:companyCode" element={children} />
              <Route path="/home" element={<p>ダッシュボード</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<LoginPage />, { wrapper: Wrapper })
}

const owner = {
  email: "owner@example.com",
  login_id: null,
  display_name: null,
  role: "admin",
  company_code: "warehouse1",
  department_ids: [],
}

const recorder = {
  email: null,
  login_id: "ward0001",
  display_name: null,
  role: "recorder",
  company_code: "warehouse1",
  department_ids: [1],
}

describe("ログイン画面", () => {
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

  it("会社コードなしのアドレスでは会社コード欄を出す", async () => {
    renderPage("/login")
    expect(await screen.findByLabelText("会社コード")).toBeTruthy()
    expect(screen.getByLabelText("メールアドレス")).toBeTruthy()
  })

  it("会社コード付きのアドレスでは会社コード欄を出さない", async () => {
    renderPage("/login/warehouse1")
    expect(await screen.findByLabelText("アカウントID")).toBeTruthy()
    expect(screen.queryByLabelText("会社コード")).toBeNull()
    expect(screen.queryByLabelText("メールアドレス")).toBeNull()
    expect(screen.getByRole("link", { name: "契約者のログイン" }).getAttribute("href")).toBe("/login")
  })

  it("会社コードの形が違うアドレスでは入力欄を出さない", async () => {
    renderPage("/login/short")
    expect(await screen.findByText("このアドレスの会社コードは正しくありません。")).toBeTruthy()
    expect(screen.queryByLabelText("アカウントID")).toBeNull()
    expect(screen.queryByLabelText("会社コード")).toBeNull()
  })

  it("契約者はメールアドレスでログインできる", async () => {
    const { ApiError } = await import("../../lib/api")
    const user = userEvent.setup()
    api.mockImplementation(async (path: string, options?: { method?: string; body?: { email?: string; password?: string } }) => {
      if (path === "/me") throw new Error("未ログイン")
      if (path === "/session" && options?.method === "POST") {
        if (options.body?.password !== "password12") throw new ApiError(401, ["メールアドレスかパスワードが正しくありません"])
        return { user: owner }
      }
      throw new Error(path)
    })
    renderPage("/login")
    const ownerForm = (await screen.findByRole("heading", { name: "契約者" })).closest("form")
    if (!ownerForm) throw new Error("契約者の入力欄がありません")
    await user.type(within(ownerForm).getByLabelText("メールアドレス"), "owner@example.com")
    await user.type(within(ownerForm).getByLabelText("パスワード"), "wrong-password")
    await user.click(within(ownerForm).getByRole("button", { name: "ログイン" }))
    expect(await screen.findByText("メールアドレスかパスワードが正しくありません")).toBeTruthy()

    await user.clear(within(ownerForm).getByLabelText("パスワード"))
    await user.type(within(ownerForm).getByLabelText("パスワード"), "password12")
    await user.click(within(ownerForm).getByRole("button", { name: "ログイン" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/session", {
        method: "POST",
        body: { email: "owner@example.com", password: "password12" },
      })
    })
    expect(await screen.findByText("ダッシュボード")).toBeTruthy()
  })

  it("担当者と記録者は会社コードとアカウントIDでログインできる", async () => {
    const { ApiError } = await import("../../lib/api")
    const user = userEvent.setup()
    api.mockImplementation(async (path: string, options?: { method?: string; body?: { password?: string } }) => {
      if (path === "/me") throw new Error("未ログイン")
      if (path === "/session" && options?.method === "POST") {
        if (options.body?.password !== "password12") {
          throw new ApiError(401, ["会社コード、アカウントID、パスワードのいずれかが正しくありません"])
        }
        return { user: recorder }
      }
      throw new Error(path)
    })
    renderPage("/login")
    const staffForm = (await screen.findByRole("heading", { name: "担当者・記録者" })).closest("form")
    if (!staffForm) throw new Error("担当者の入力欄がありません")
    await user.type(within(staffForm).getByLabelText("会社コード"), "warehouse1")
    await user.type(within(staffForm).getByLabelText("アカウントID"), "ward0001")
    await user.type(within(staffForm).getByLabelText("パスワード"), "wrong-password")
    await user.click(within(staffForm).getByRole("button", { name: "ログイン" }))
    expect(await screen.findByText("会社コード、アカウントID、パスワードのいずれかが正しくありません")).toBeTruthy()

    await user.clear(within(staffForm).getByLabelText("パスワード"))
    await user.type(within(staffForm).getByLabelText("パスワード"), "password12")
    await user.click(within(staffForm).getByRole("button", { name: "ログイン" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/session", {
        method: "POST",
        body: { company_code: "warehouse1", login_id: "ward0001", password: "password12" },
      })
    })
    expect(await screen.findByText("ダッシュボード")).toBeTruthy()
  })

  it("会社コード付きのアドレスでは、その会社コードでログインする", async () => {
    const user = userEvent.setup()
    api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/me") throw new Error("未ログイン")
      if (path === "/session" && options?.method === "POST") return { user: recorder }
      throw new Error(path)
    })
    renderPage("/login/warehouse1")
    await user.type(await screen.findByLabelText("アカウントID"), "ward0001")
    await user.type(screen.getByLabelText("パスワード"), "password12")
    await user.click(screen.getByRole("button", { name: "ログイン" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/session", {
        method: "POST",
        body: { company_code: "warehouse1", login_id: "ward0001", password: "password12" },
      })
    })
    expect(await screen.findByText("ダッシュボード")).toBeTruthy()
  })
})
