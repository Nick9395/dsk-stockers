import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FlashProvider } from "../shell/flash"
import { ResetPasswordPage } from "./ResetPasswordPage"

const api = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", () => ({ api }))

function renderPage(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/password/reset" element={children} />
              <Route path="/home" element={<p>ダッシュボード</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<ResetPasswordPage />, { wrapper: Wrapper })
}

describe("パスワード再設定", () => {
  beforeEach(() => {
    localStorage.clear()
    api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/password" && options?.method === "PUT") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: null,
            role: "admin",
            company_code: "warehouse1",
            department_ids: [],
          },
        }
      }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("新しいパスワードを設定してログインする", async () => {
    const user = userEvent.setup()
    renderPage("/password/reset?reset_password_token=reset-token")
    await user.type(await screen.findByLabelText("パスワード"), "newpassword12")
    await user.type(screen.getByLabelText("パスワード（確認）"), "newpassword12")
    await user.click(screen.getByRole("button", { name: "パスワードを設定する" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/password", {
        method: "PUT",
        body: {
          reset_password_token: "reset-token",
          password: "newpassword12",
          password_confirmation: "newpassword12",
        },
      })
    })
    expect(await screen.findByText("ダッシュボード")).toBeTruthy()
  })

  it("再設定トークンがないときは入力欄を出さない", async () => {
    renderPage("/password/reset")
    expect(await screen.findByText("この再設定リンクは無効です。もう一度メールの送信からやり直してください。")).toBeTruthy()
    expect(screen.queryByLabelText("パスワード")).toBeNull()
  })
})
