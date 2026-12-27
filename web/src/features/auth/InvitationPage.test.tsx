import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FlashProvider } from "../shell/flash"
import { InvitationPage } from "./InvitationPage"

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
              <Route path="/invitation/accept" element={children} />
              <Route path="/home" element={<p>ダッシュボード</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<InvitationPage />, { wrapper: Wrapper })
}

describe("招待の登録", () => {
  beforeEach(() => {
    localStorage.clear()
    api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/invitation?invitation_token=invite-token") return { email: "owner@example.com" }
      if (path === "/invitation" && options?.method === "PUT") {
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

  it("招待されたメールアドレスを出し、会社コードとパスワードで登録する", async () => {
    const user = userEvent.setup()
    renderPage("/invitation/accept?invitation_token=invite-token")
    expect(await screen.findByDisplayValue("owner@example.com")).toBeTruthy()
    await user.type(screen.getByLabelText("会社コード"), "warehouse1")
    await user.type(screen.getByLabelText("パスワード"), "password12")
    await user.type(screen.getByLabelText("パスワード（確認）"), "password12")
    await user.click(screen.getByRole("button", { name: "登録してはじめる" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/invitation", {
        method: "PUT",
        body: {
          invitation_token: "invite-token",
          company_code: "warehouse1",
          password: "password12",
          password_confirmation: "password12",
        },
      })
    })
    expect(await screen.findByText("ダッシュボード")).toBeTruthy()
  })

  it("招待トークンがないときは登録欄を出さない", async () => {
    renderPage("/invitation/accept")
    expect(await screen.findByText("この招待リンクは無効です。運営者に招待を依頼してください。")).toBeTruthy()
    expect(screen.queryByLabelText("会社コード")).toBeNull()
  })
})
