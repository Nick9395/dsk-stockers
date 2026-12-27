import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FlashProvider } from "../shell/flash"
import { NameFormPage } from "./NameFormPage"
import { NameListPage } from "./NameListPage"
import { departmentMaster, purposeMaster, staffMaster, type NameMaster } from "./nameMasters"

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

const masters: Array<{ master: NameMaster; name: string; nextName: string }> = [
  { master: departmentMaster, name: "総務", nextName: "経理" },
  { master: purposeMaster, name: "清掃", nextName: "点検" },
  { master: staffMaster, name: "山田", nextName: "佐藤" },
]

function renderList(master: NameMaster) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    )
  }
  return render(<NameListPage master={master} />, { wrapper: Wrapper })
}

function renderForm(master: NameMaster, path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <FlashProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path={`${master.path}/new`} element={children} />
              <Route path={`${master.path}/:recordId`} element={children} />
              <Route path={master.path} element={<p>{master.title}一覧</p>} />
            </Routes>
          </MemoryRouter>
        </FlashProvider>
      </QueryClientProvider>
    )
  }
  return render(<NameFormPage master={master} />, { wrapper: Wrapper })
}

describe("部署・用途・職員", () => {
  beforeEach(() => {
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
      for (const { master, name } of masters) {
        if (path === master.apiPath && options?.method === "POST") {
          return { [master.record]: { id: 2, name: options.body?.name } }
        }
        if (path === master.apiPath) {
          return { [master.collection]: [{ id: 1, name }], active_count: 1 }
        }
        if (path === `${master.apiPath}/1`) {
          if (options?.method === "PATCH") return { [master.record]: { id: 1, name: options.body?.name } }
          return { [master.record]: { id: 1, name } }
        }
      }
      throw new Error(path)
    })
  })

  afterEach(() => {
    cleanup()
    api.mockReset()
  })

  it.each(masters)("$master.title の一覧から変更画面へ進める", async ({ master, name }) => {
    renderList(master)
    const table = await screen.findByRole("table")
    expect(table.textContent).toContain(name)
    expect(screen.getAllByRole("link", { name })[0]?.getAttribute("href")).toBe(`${master.path}/1`)
    expect(screen.getByRole("link", { name: `${master.title}を登録` }).getAttribute("href")).toBe(`${master.path}/new`)
  })

  it.each(masters)("$master.title を登録する", async ({ master, nextName }) => {
    const user = userEvent.setup()
    renderForm(master, `${master.path}/new`)
    await user.type(await screen.findByLabelText(master.field), nextName)
    await user.click(screen.getByRole("button", { name: "登録" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(master.apiPath, { method: "POST", body: { name: nextName } })
    })
    expect(await screen.findByText(`${master.title}一覧`)).toBeTruthy()
  })

  it.each(masters)("$master.title を読み込み、名前を変えて保存する", async ({ master, name, nextName }) => {
    const user = userEvent.setup()
    renderForm(master, `${master.path}/1`)
    const field = await screen.findByLabelText(master.field)
    expect((field as HTMLInputElement).value).toBe(name)
    await user.clear(field)
    await user.type(field, nextName)
    await user.click(screen.getByRole("button", { name: "保存" }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(`${master.apiPath}/1`, { method: "PATCH", body: { name: nextName } })
    })
    expect(await screen.findByText(`${master.title}一覧`)).toBeTruthy()
  })
})
