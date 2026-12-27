import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FlashProvider } from "../shell/flash"
import { AccountEditPage } from "./AccountEditPage"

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

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={["/accounts/2"]}>
            <Routes>
              <Route path="/accounts/:accountId" element={children} />
              <Route path="/accounts" element={<p>アカウント一覧</p>} />
              <Route path="/home" element={<p>ダッシュボード</p>} />
              <Route path="/login" element={<p>ログイン</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<AccountEditPage />, { wrapper: Wrapper })
}

describe("アカウント編集", () => {
  beforeEach(() => {
    api.mockImplementation(async (path: string, options?: { method?: string; body?: { display_name?: string; department_ids?: number[] } }) => {
      if (path === "/me") {
        return {
          user: {
            email: "owner@example.com",
            login_id: null,
            display_name: "契約者",
            role: "admin",
            company_code: "company01",
            department_ids: [],
          },
        }
      }
      if (path === "/accounts/2" && options?.method === "PATCH") {
        return {
          account: {
            id: 2,
            role: "recorder",
            email: null,
            login_id: "ward0002",
            display_name: options.body?.display_name ?? "記録者",
            department_ids: options.body?.department_ids ?? [],
          },
        }
      }
      if (path === "/accounts/2" && options?.method === "DELETE") return undefined
      if (path === "/accounts/2") {
        return {
          account: {
            id: 2,
            role: "recorder",
            email: null,
            login_id: "ward0002",
            display_name: "記録者",
            department_ids: [],
          },
        }
      }
      if (path === "/departments") return { departments: [{ id: 1, name: "総務" }] }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it("表示名、所属部署、パスワード上書き、削除ができる", async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true)
    renderPage()
    const name = await screen.findByLabelText("表示名（任意）")
    expect((name as HTMLInputElement).value).toBe("記録者")
    await user.clear(name)
    await user.type(name, "南病棟")
    await user.click(screen.getByRole("button", { name: "表示名を保存" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/accounts/2", { method: "PATCH", body: { display_name: "南病棟" } })
    })

    await user.click(screen.getByRole("checkbox", { name: "総務" }))
    await user.click(screen.getByRole("button", { name: "所属部署を保存" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/accounts/2", { method: "PATCH", body: { department_ids: [1] } })
    })

    await user.type(screen.getByLabelText("新しいパスワード"), "newpassword12")
    await user.type(screen.getByLabelText("新しいパスワード（確認）"), "newpassword12")
    await user.click(screen.getByRole("button", { name: "上書き保存" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/accounts/2", {
        method: "PATCH",
        body: { password: "newpassword12", password_confirmation: "newpassword12" },
      })
    })
    expect(await screen.findByText("新しいパスワードは newpassword12 です。この画面を離れると再表示できません。")).toBeTruthy()

    await user.click(screen.getByRole("button", { name: "削除" }))
    expect(confirm).toHaveBeenCalledWith("このアカウントを削除します。ログインできなくなります。")
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("/accounts/2", { method: "DELETE" })
    })
    expect(await screen.findByText("アカウント一覧")).toBeTruthy()
    confirm.mockRestore()
  })
})
