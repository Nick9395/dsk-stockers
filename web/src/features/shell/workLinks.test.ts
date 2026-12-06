import { describe, expect, it } from "vitest"
import { workLinks } from "./workLinks"

describe("作業ナビ", () => {
  it("役割ごとに表示する項目が決まる", () => {
    expect(workLinks("recorder").map((link) => link.label)).toEqual(["出庫"])
    expect(workLinks("editor").map((link) => link.label)).toEqual(["入庫", "出庫", "登録"])
    expect(workLinks("admin").map((link) => link.label)).toEqual(["入庫", "出庫", "登録", "ユーザー管理"])
  })
})
