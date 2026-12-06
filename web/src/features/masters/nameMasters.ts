export type NameMaster = {
  title: string
  path: string
  apiPath: string
  collection: "departments" | "purposes" | "staff_members"
  record: "department" | "purpose" | "staff_member"
  field: string
  newTitle: string
  editTitle: string
  empty: string
  missing: string
  loadError: string
  note: string
}

export const departmentMaster: NameMaster = {
  title: "部署",
  path: "/departments",
  apiPath: "/departments",
  collection: "departments",
  record: "department",
  field: "部署名",
  newTitle: "部署を登録",
  editTitle: "部署を変更",
  empty: "部署はまだありません。",
  missing: "部署が見つかりません。",
  loadError: "部署を読み込めませんでした。",
  note: "",
}

export const purposeMaster: NameMaster = {
  title: "用途",
  path: "/purposes",
  apiPath: "/purposes",
  collection: "purposes",
  record: "purpose",
  field: "用途名",
  newTitle: "用途を登録",
  editTitle: "用途を変更",
  empty: "用途はまだありません。",
  missing: "用途が見つかりません。",
  loadError: "用途を読み込めませんでした。",
  note: "出庫で選ばないときは、未区分として記録します。",
}

export const staffMaster: NameMaster = {
  title: "職員",
  path: "/staff-members",
  apiPath: "/staff_members",
  collection: "staff_members",
  record: "staff_member",
  field: "職員名",
  newTitle: "職員を登録",
  editTitle: "職員を変更",
  empty: "職員はまだありません。",
  missing: "職員が見つかりません。",
  loadError: "職員を読み込めませんでした。",
  note: "所属する部署は、アカウント設定で選びます。",
}
