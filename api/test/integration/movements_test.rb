require "test_helper"

class MovementsTest < ActionDispatch::IntegrationTest
  test "入庫は在庫と税を残し、出庫は不足しても記録できる" do
    sign_in_owner
    department = create_name("/api/departments", "department", "特養")
    create_name("/api/purposes", "purpose", "日常")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)

    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      supplier_name: " 山田商店 ",
      lines: [
        { item_id: item, storage_location_id: location, quantity: "2", unit_price: "120" },
        { item_id: item, storage_location_id: location, quantity: "1.5", unit_price: "" }
      ]
    }, as: :json
    assert_response :created
    body = response.parsed_body
    assert_equal [], body["warnings"]
    first = body["movements"][0]
    assert_equal 264, first["tax_included_amount"]
    assert_equal 240, first["tax_excluded_amount"]
    assert_equal 24, first["tax_amount"]
    assert_equal 10, first["tax_rate"]
    assert_equal 132, first["unit_price"]
    assert_equal "標準", first["tax_category"]
    assert_equal "山田商店", first["supplier_name"]
    assert_nil first["trouble_reason"]
    second = body["movements"][1]
    assert_equal 198, second["tax_included_amount"]
    assert_equal 180, second["tax_excluded_amount"]
    assert_equal 18, second["tax_amount"]

    get "/api/movements/history"
    assert_response :success
    history_line = response.parsed_body["entries"].find { |entry| entry["entry_type"] == "movement" && entry["quantity"] == "2" }
    assert_equal 132, history_line["unit_price"]
    assert_equal "山田商店", history_line["supplier_name"]
    assert_nil history_line["note"]

    get "/api/stock", params: { item_id: item, storage_location_id: location }
    assert_response :success
    assert_equal "3.5", response.parsed_body["quantity"]

    post "/api/movements", params: {
      kind: "outbound",
      occurred_on: Date.current.iso8601,
      lines: [
        { item_id: item, storage_location_id: location, department_id: department, quantity: "5", unit_price: "120" }
      ]
    }, as: :json
    assert_response :created
    warning = response.parsed_body["warnings"].first
    assert_includes warning, "手袋（倉庫南）の在庫が不足します"
    assert_includes warning, "-1.5"
    outbound_id = response.parsed_body.dig("movements", 0, "id")

    get "/api/stock", params: { item_id: item, storage_location_id: location }
    assert_equal "-1.5", response.parsed_body["quantity"]

    delete "/api/movements/#{outbound_id}"
    assert_response :no_content
    get "/api/stock", params: { item_id: item, storage_location_id: location }
    assert_equal "3.5", response.parsed_body["quantity"]
    assert_equal 1, MovementDeletion.count
    get "/api/movements/history", params: { kind: "deletion" }
    assert_nil response.parsed_body["entries"].first["unit_price"]

    delete "/api/movements/#{outbound_id}"
    assert_response :not_found

    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current + 1,
      lines: [{ item_id: item, storage_location_id: location, quantity: "1" }]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "未来の日付は記録できません"
  end

  test "税なしは税額0で、適用前の日付は記録できない" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("水", "税なし", 100)
    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, quantity: "1", unit_price: "100" }]
    }, as: :json
    assert_response :created
    line = response.parsed_body.dig("movements", 0)
    assert_equal 0, line["tax_rate"]
    assert_equal 100, line["tax_included_amount"]
    assert_equal 100, line["tax_excluded_amount"]
    assert_equal 0, line["tax_amount"]
    assert_equal "税なし", line["tax_category"]

    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: "2019-09-30",
      lines: [{ item_id: item, storage_location_id: location, quantity: "1" }]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この日付の税率が設定されていません"

    standard = create_item("箱", "標準", 100)
    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: "2019-09-30",
      lines: [{ item_id: standard, storage_location_id: location, quantity: "1" }]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この日付の税率が設定されていません"
  end

  test "記録者は出庫と倉庫へもどすができ、自分の記録だけ削除できる" do
    sign_in_owner
    own_department = create_name("/api/departments", "department", "南病棟")
    other_department = create_name("/api/departments", "department", "北病棟")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    post "/api/movements", params: inbound_params(item, location, "10"), as: :json
    assert_response :created
    issue("recorder", "record001")
    patch "/api/accounts/#{User.find_by!(login_id: "record001").id}", params: {
      department_ids: [own_department]
    }, as: :json
    assert_response :success
    assert_equal [own_department], response.parsed_body.dig("account", "department_ids")

    post "/api/movements", params: outbound_params(item, location, own_department, "1"), as: :json
    own_outbound = response.parsed_body.dig("movements", 0, "id")
    post "/api/movements", params: outbound_params(item, location, other_department, "1"), as: :json
    other_outbound = response.parsed_body.dig("movements", 0, "id")

    delete "/api/session"
    post "/api/session", params: staff_login("record001"), as: :json
    assert_response :success
    get "/api/items"
    assert_response :success
    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :forbidden
    post "/api/movements", params: inbound_params(item, location, "1").merge(kind: "stocktake"), as: :json
    assert_response :forbidden
    post "/api/departments", params: { name: "新しい部署" }, as: :json
    assert_response :forbidden

    post "/api/movements", params: outbound_params(item, location, own_department, "1"), as: :json
    assert_response :created
    recorder_outbound = response.parsed_body.dig("movements", 0, "id")
    get "/api/movements"
    assert_response :success
    outbound_ids = response.parsed_body["outbound"].map { |row| row["id"] }
    assert_includes outbound_ids, own_outbound
    assert_includes outbound_ids, other_outbound
    assert_equal 1, response.parsed_body["inbound"].size

    delete "/api/movements/#{other_outbound}"
    assert_response :forbidden
    delete "/api/movements/#{recorder_outbound}"
    assert_response :no_content
    assert_equal 1, MovementDeletion.where(kind: "outbound").count
  end

  test "軽減税率は8%で分ける" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("弁当", "軽減", 100)
    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, quantity: "1", unit_price: "100" }]
    }, as: :json
    assert_response :created
    line = response.parsed_body.dig("movements", 0)
    assert_equal 8, line["tax_rate"]
    assert_equal 108, line["unit_price"]
    assert_equal 108, line["tax_included_amount"]
    assert_equal 100, line["tax_excluded_amount"]
    assert_equal 8, line["tax_amount"]
    assert_equal "軽減", line["tax_category"]
  end

  test "別の会社の在庫と入出庫は見えない" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :created

    sign_in_owner(email: "movement-other@example.com", company_code: "movement02")
    get "/api/movements"
    assert_response :success
    assert_equal [], response.parsed_body["inbound"]
    assert_equal [], response.parsed_body["outbound"]
    get "/api/items"
    assert_response :success
    assert_equal [], response.parsed_body["items"]
    get "/api/items/#{item}"
    assert_response :not_found
    get "/api/stock", params: { item_id: item, storage_location_id: location }
    assert_response :not_found
    assert_includes response.parsed_body["errors"], "在庫の対象が見つかりません"
    assert_no_difference("Movement.count") do
      post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    end
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "品名を選択してください"
  end

  test "不正な数量と、入庫の部署と、出庫の仕入先は記録しない" do
    sign_in_owner
    department = create_name("/api/departments", "department", "南病棟")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)

    assert_no_difference("Movement.count") do
      post "/api/movements", params: inbound_params(item, location, "0"), as: :json
    end
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "数量は0より大きく、小数第3位までの数で入力してください"

    post "/api/movements", params: inbound_params(item, location, "1.2345"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "数量は0より大きく、小数第3位までの数で入力してください"

    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, department_id: department, quantity: "1" }]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "部署は出庫だけに記録します"

    post "/api/movements", params: outbound_params(item, location, department, "1").merge(supplier_name: "山田商店"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "仕入先は入庫とトラブル記録だけに記録します"
  end

  test "行の単価を変えても物品マスタの単価は変わらない" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, quantity: "1", unit_price: "200" }]
    }, as: :json
    assert_response :created
    assert_equal 220, response.parsed_body.dig("movements", 0, "unit_price")
    assert_equal 120, Item.find(item).unit_price
  end

  test "倉庫へもどすは部署の持ち出し数量までで、単価は直近の出庫を使う" do
    sign_in_owner
    department = create_name("/api/departments", "department", "南病棟")
    other = create_name("/api/departments", "department", "北病棟")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    post "/api/movements", params: inbound_params(item, location, "20"), as: :json
    assert_response :created
    post "/api/movements", params: outbound_params(item, location, department, "4").merge(
      lines: [{ item_id: item, storage_location_id: location, department_id: department, quantity: "4", unit_price: "150" }]
    ), as: :json
    assert_response :created
    post "/api/movements", params: outbound_params(item, location, other, "10"), as: :json
    assert_response :created
    post "/api/tax_rates", params: { name: "標準", rate: "20", effective_on: Date.current.iso8601 }, as: :json
    assert_response :created

    post "/api/movements", params: {
      kind: "warehouse_return",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, department_id: department, quantity: "5", unit_price: "1" }]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"].first, "倉庫へもどせる数量は4です"

    post "/api/movements", params: {
      kind: "warehouse_return",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, department_id: department, quantity: "3", unit_price: "1" }]
    }, as: :json
    assert_response :created
    line = response.parsed_body.dig("movements", 0)
    assert_equal 165, line["unit_price"]
    assert_equal 10, line["tax_rate"]
    assert_equal "標準", line["tax_category"]
    assert_equal 495, line["tax_included_amount"]
    assert_equal 450, line["tax_excluded_amount"]
    assert_equal 45, line["tax_amount"]
    assert_equal "warehouse_return", line["kind"]
    get "/api/stock", params: { item_id: item, storage_location_id: location }
    assert_equal "9", response.parsed_body["quantity"]
  end

  test "税込単価と金額の端数は円未満を切り捨てる" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("端数", "標準", 1)
    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, quantity: "3", unit_price: "1" }]
    }, as: :json
    assert_response :created
    line = response.parsed_body.dig("movements", 0)
    assert_equal 1, line["unit_price"]
    assert_equal 3, line["tax_included_amount"]
    assert_equal 2, line["tax_excluded_amount"]
    assert_equal 1, line["tax_amount"]
  end

  test "1回の記録で行ごとの税率を使う" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    standard = create_item("手袋", "標準", 100)
    exempt = create_item("水", "税なし", 100)
    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      lines: [
        { item_id: standard, storage_location_id: location, quantity: "1" },
        { item_id: exempt, storage_location_id: location, quantity: "1" }
      ]
    }, as: :json
    assert_response :created
    lines = response.parsed_body["movements"]
    assert_equal 110, lines[0]["unit_price"]
    assert_equal 10, lines[0]["tax_rate"]
    assert_equal "標準", lines[0]["tax_category"]
    assert_equal 110, lines[0]["tax_included_amount"]
    assert_equal 100, lines[1]["unit_price"]
    assert_equal 0, lines[1]["tax_rate"]
    assert_equal "税なし", lines[1]["tax_category"]
    assert_equal 100, lines[1]["tax_included_amount"]
    assert_equal 0, lines[1]["tax_amount"]
  end

  test "税抜単価が空なら0円で、小数の単価は記録しない" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    company = User.order(:id).last.company
    post "/api/items", params: {
      name: "空単価",
      kind: "consumable",
      unit: "個",
      tax_rate_name_id: company.tax_rate_names.find_by!(name: "標準").id,
      unit_price: ""
    }, as: :json
    assert_response :created
    item = response.parsed_body.dig("item", "id")
    assert_nil response.parsed_body.dig("item", "unit_price")

    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :created
    line = response.parsed_body.dig("movements", 0)
    assert_equal 0, line["unit_price"]
    assert_equal 0, line["tax_included_amount"]
    assert_equal 0, line["tax_amount"]

    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, quantity: "1", unit_price: "12.5" }]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "税抜単価は0以上99999999以下の整数で入力してください"
  end

  test "権限のない部署と、存在しない所属先は保存しない" do
    sign_in_owner
    department = create_name("/api/departments", "department", "南病棟")
    other = create_name("/api/departments", "department", "北病棟")
    staff = create_name("/api/staff_members", "staff_member", "山田")
    editor_id = issue("editor", "editor0001")

    patch "/api/department_staff", params: {
      assignments: [{ department_id: department, staff_member_ids: [999_999] }]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "職員が見つかりません"

    patch "/api/accounts/#{editor_id}", params: { department_ids: [999_999] }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "所属部署に、使えない部署が含まれています"

    patch "/api/accounts/#{editor_id}", params: { department_ids: [department] }, as: :json
    assert_response :success
    patch "/api/accounts/#{editor_id}", params: { department_ids: [other] }, as: :json
    assert_response :success
    assert_equal [other], response.parsed_body.dig("account", "department_ids")

    delete "/api/session"
    post "/api/session", params: staff_login("editor0001"), as: :json
    assert_response :success
    patch "/api/department_staff", params: {
      assignments: [{ department_id: department, staff_member_ids: [staff] }]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この部署の職員は設定できません"

    patch "/api/department_staff", params: {
      assignments: [{ department_id: other, staff_member_ids: [staff] }]
    }, as: :json
    assert_response :success
    assert_equal [staff], response.parsed_body.dig("departments", 0, "staff_member_ids")
  end

  test "職員は行の部署すべてに所属しているときだけ出庫に付けられる" do
    sign_in_owner
    department = create_name("/api/departments", "department", "南病棟")
    other = create_name("/api/departments", "department", "北病棟")
    staff = create_name("/api/staff_members", "staff_member", "山田")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    patch "/api/department_staff", params: {
      assignments: [{ department_id: department, staff_member_ids: [staff] }]
    }, as: :json
    assert_response :success

    post "/api/movements", params: outbound_params(item, location, other, "1").merge(staff_member_id: staff), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "選択した職員は、この部署に所属していません"

    post "/api/movements", params: outbound_params(item, location, department, "1").merge(staff_member_id: staff), as: :json
    assert_response :created
    assert_equal "山田", response.parsed_body.dig("movements", 0, "staff_member_name")
  end

  test "物品の税区分と税抜単価を変えても、過去の記録の税込単価は変わらない" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :created
    movement_id = response.parsed_body.dig("movements", 0, "id")

    company = User.order(:id).last.company
    patch "/api/items/#{item}", params: {
      name: "手袋",
      kind: "consumable",
      unit: "個",
      tax_rate_name_id: company.tax_rate_names.find_by!(name: "軽減").id,
      unit_price: "200"
    }, as: :json
    assert_response :success
    assert_equal "軽減", response.parsed_body.dig("item", "tax_rate_name")
    assert_equal 200, response.parsed_body.dig("item", "unit_price")

    movement = Movement.find(movement_id)
    assert_equal 132, movement.unit_price
    assert_equal 132, movement.tax_included_amount
    assert_equal 120, movement.tax_excluded_amount
    assert_equal "標準", movement.tax_category
    assert_equal 10, movement.tax_rate

    get "/api/movements/history"
    assert_response :success
    history_line = response.parsed_body["entries"].find { |entry| entry["id"] == movement_id }
    assert_equal 132, history_line["unit_price"]
    assert_equal 132, history_line["tax_included_amount"]
  end

  test "削除した物品と保管場所では記録できない" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    spare = create_item("マスク", "標準", 100)

    delete "/api/items/#{item}"
    assert_response :no_content
    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "品名を選択してください"
    assert_equal 0, Movement.count

    delete "/api/storage_locations/#{location}"
    assert_response :no_content
    post "/api/movements", params: inbound_params(spare, location, "1"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "保管場所を選択してください"
    assert_equal 0, Movement.count
  end

  test "担当者は他人の記録を削除できず、記録者の履歴に削除ログは出ない" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    post "/api/movements", params: inbound_params(item, location, "2"), as: :json
    assert_response :created
    kept_id = response.parsed_body.dig("movements", 0, "id")
    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :created
    deleted_id = response.parsed_body.dig("movements", 0, "id")
    delete "/api/movements/#{deleted_id}"
    assert_response :no_content

    issue("editor", "editor0001")
    issue("recorder", "record001")

    delete "/api/session"
    post "/api/session", params: staff_login("editor0001"), as: :json
    assert_response :success
    delete "/api/movements/#{kept_id}"
    assert_response :forbidden
    assert_includes response.parsed_body["errors"], "この記録は削除できません"
    assert Movement.exists?(kept_id)

    delete "/api/session"
    post "/api/session", params: staff_login("record001"), as: :json
    assert_response :success
    get "/api/movements/history"
    assert_response :success
    entries = response.parsed_body["entries"]
    assert entries.none? { |entry| entry["entry_type"] == "deletion" }
    assert entries.any? { |entry| entry["id"] == kept_id && entry["entry_type"] == "movement" }
  end

  test "トラブル記録は在庫を変えず、不良品と誤納品だけ在庫を減らせる" do
    sign_in_owner
    department = create_name("/api/departments", "department", "南病棟")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    other = create_item("マスク", "標準", 100)
    post "/api/movements", params: inbound_params(item, location, "10"), as: :json
    assert_response :created
    assert_equal "10", stock_quantity(item, location)

    post "/api/movements", params: trouble_params(item, "shortage", "2"), as: :json
    assert_response :created
    shortage = response.parsed_body.dig("movements", 0)
    assert_nil shortage["storage_location_name"]
    assert_equal false, shortage["can_reduce"]
    assert_equal "10", stock_quantity(item, location)

    post "/api/movements", params: trouble_params(item, "failure", "1"), as: :json
    assert_response :created
    failure_id = response.parsed_body.dig("movements", 0, "id")
    post "/api/movements", params: reduction_params(failure_id, item, location, "1"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "個数不足と故障からは在庫を減らせません"
    assert_equal "10", stock_quantity(item, location)

    post "/api/movements", params: trouble_params(item, "defect", "3").merge(
      supplier_name: "山田商店",
      note: "箱が潰れていた",
      lines: [{ item_id: item, department_id: department, quantity: "3" }]
    ), as: :json
    assert_response :created
    defect = response.parsed_body.dig("movements", 0)
    defect_id = defect["id"]
    assert_equal 132, defect["unit_price"]
    assert_equal "標準", defect["tax_category"]
    assert_equal "山田商店", defect["supplier_name"]
    assert_equal "箱が潰れていた", defect["note"]
    assert_equal "南病棟", defect["department_name"]
    assert_nil defect["storage_location_name"]
    assert_equal true, defect["can_reduce"]
    assert_equal "0", defect["reduced_quantity"]
    assert_equal "3", defect["remaining_quantity"]
    assert_equal "10", stock_quantity(item, location)

    post "/api/movements", params: {
      kind: "trouble",
      occurred_on: Date.current.iso8601,
      trouble_reason: "defect",
      lines: [
        { item_id: item, quantity: "1" },
        { item_id: item, quantity: "1" }
      ]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "トラブル記録は1件につき1つの物品です"

    post "/api/movements", params: inbound_params(item, location, "1").merge(trouble_reason: "shortage"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "納品トラブルはトラブル記録に書いてください"

    issue("editor", "trouble01")
    issue("recorder", "trouble02")
    delete "/api/session"
    post "/api/session", params: staff_login("trouble01"), as: :json
    assert_response :success

    post "/api/movements", params: reduction_params(defect_id, item, nil, "1"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "保管場所を選択してください"
    post "/api/movements", params: reduction_params(defect_id, item, location, "11"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"].first, "在庫は10です"
    post "/api/movements", params: reduction_params(defect_id, item, location, "4"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "数量はトラブル記録の範囲にしてください"
    post "/api/movements", params: reduction_params(defect_id, other, location, "1"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "物品はトラブル記録と同じものにしてください"

    post "/api/movements", params: reduction_params(defect_id, item, location, "2"), as: :json
    assert_response :created
    reduction_id = response.parsed_body.dig("movements", 0, "id")
    assert_equal "8", stock_quantity(item, location)
    get "/api/movements/#{defect_id}"
    assert_response :success
    shown = response.parsed_body["movement"]
    assert_equal "2", shown["reduced_quantity"]
    assert_equal "1", shown["remaining_quantity"]
    entry = response.parsed_body["entry"]
    assert_equal "movement", entry["entry_type"]
    assert_equal defect_id, entry["id"]
    assert_equal "2", entry["reduced_quantity"]
    assert_nil entry["balance"]
    assert entry["recorded_by_name"].present?

    get "/api/movements"
    assert_response :success
    body = response.parsed_body
    assert_equal 1, body["inbound"].size
    assert body["inbound"].none? { |row| row["kind"] == "trouble" }
    assert_includes body["trouble"].map { |row| row["id"] }, defect_id
    assert_includes body["trouble"].map { |row| row["id"] }, reduction_id

    get "/api/movements/history"
    assert_response :success
    entries = response.parsed_body["entries"]
    trouble_entry = entries.find { |entry| entry["id"] == defect_id }
    assert_equal "2", trouble_entry["reduced_quantity"]
    assert_equal true, trouble_entry["can_reduce"]
    assert_nil trouble_entry["unit_price"]
    assert_nil trouble_entry["tax_category"]
    assert_nil trouble_entry["tax_rate"]
    assert_nil trouble_entry["tax_excluded_amount"]
    assert_nil trouble_entry["tax_amount"]
    assert_nil trouble_entry["tax_included_amount"]
    assert_equal "山田商店", trouble_entry["supplier_name"]
    assert_equal "箱が潰れていた", trouble_entry["note"]
    assert_nil trouble_entry["balance"]
    reduction_entry = entries.find { |entry| entry["id"] == reduction_id }
    assert_equal "stock_reduction", reduction_entry["kind"]
    assert_equal "defect", reduction_entry["trouble_reason"]
    assert_nil reduction_entry["unit_price"]
    assert_nil reduction_entry["tax_category"]
    assert_nil reduction_entry["tax_rate"]
    assert_nil reduction_entry["tax_excluded_amount"]
    assert_nil reduction_entry["tax_amount"]
    assert_nil reduction_entry["supplier_name"]
    assert_equal "8", reduction_entry["balance"]

    delete "/api/session"
    post "/api/session", params: staff_login("trouble02"), as: :json
    assert_response :success
    post "/api/movements", params: trouble_params(item, "shortage", "1"), as: :json
    assert_response :created
    post "/api/movements", params: reduction_params(defect_id, item, location, "1"), as: :json
    assert_response :forbidden
    get "/api/movements/history"
    recorder_entry = response.parsed_body["entries"].find { |entry| entry["id"] == defect_id }
    assert_equal false, recorder_entry["can_reduce"]
    assert_equal "2", recorder_entry["reduced_quantity"]
    delete "/api/movements/#{reduction_id}"
    assert_response :forbidden
    assert_equal "8", stock_quantity(item, location)

    delete "/api/session"
    post "/api/session", params: { email: "movement-owner@example.com", password: "password12" }, as: :json
    assert_response :success
    delete "/api/movements/#{defect_id}"
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "在庫を減らした記録があるため、先にその記録を削除してください"
    assert Movement.exists?(defect_id)
    delete "/api/movements/#{reduction_id}"
    assert_response :no_content
    assert_equal "10", stock_quantity(item, location)
    delete "/api/movements/#{defect_id}"
    assert_response :no_content

    post "/api/movements", params: trouble_params(item, "wrong_delivery", "1"), as: :json
    assert_response :created
    wrong_id = response.parsed_body.dig("movements", 0, "id")
    post "/api/movements", params: reduction_params(wrong_id, item, location, "1"), as: :json
    assert_response :created
    assert_equal "9", stock_quantity(item, location)
  end

  test "ダッシュボードは新しい10件と、その年の件数を返す" do
    sign_in_owner
    location = create_name("/api/storage_locations", "storage_location", "北倉庫")
    item = create_item("単3電池", "標準", 100)
    staff = create_name("/api/staff_members", "staff_member", "佐藤")
    today = Date.current

    post "/api/movements", params: inbound_params(item, location, "20").merge(occurred_on: "2024-06-01"), as: :json
    assert_response :created
    old_id = response.parsed_body.dig("movements", 0, "id")
    post "/api/movements", params: inbound_params(item, location, "10"), as: :json
    assert_response :created
    post "/api/movements", params: trouble_params(item, "defect", "3"), as: :json
    assert_response :created
    trouble_id = response.parsed_body.dig("movements", 0, "id")
    post "/api/movements", params: reduction_params(trouble_id, item, location, "1"), as: :json
    assert_response :created
    reduction_id = response.parsed_body.dig("movements", 0, "id")
    7.times do
      post "/api/movements", params: inbound_params(item, location, "1"), as: :json
      assert_response :created
    end
    post "/api/movements", params: inbound_params(item, location, "1").merge(staff_member_id: staff), as: :json
    assert_response :created
    newest_id = response.parsed_body.dig("movements", 0, "id")

    get "/api/movements"
    assert_response :success
    body = response.parsed_body
    latest = body["latest"]
    assert_equal 10, latest.size
    assert_equal newest_id, latest.first["id"]
    assert_equal "inbound", latest.first["kind"]
    assert_equal "1", latest.first["quantity"]
    assert_equal "37", latest.first["balance"]
    assert_equal "佐藤", latest.first["staff_member_name"]
    assert_not_includes latest.map { |row| row["id"] }, old_id
    trouble = latest.find { |row| row["id"] == trouble_id }
    assert_equal "trouble", trouble["kind"]
    assert_equal "defect", trouble["trouble_reason"]
    assert_nil trouble["balance"]
    reduction = latest.find { |row| row["id"] == reduction_id }
    assert_equal "stock_reduction", reduction["kind"]
    assert_equal "29", reduction["balance"]
    assert_equal [], body["shortages"]
    assert_equal today.year, body.dig("contribution", "year")
    assert_equal (2024..today.year).to_a.reverse, body.dig("contribution", "years")
    assert_equal 11, body.dig("contribution", "counts", today.iso8601)
    assert_nil body.dig("contribution", "counts", "2024-06-01")

    get "/api/movements", params: { year: 2024 }
    assert_response :success
    assert_equal 2024, response.parsed_body.dig("contribution", "year")
    assert_equal 1, response.parsed_body.dig("contribution", "counts", "2024-06-01")
    assert_nil response.parsed_body.dig("contribution", "counts", today.iso8601)

    get "/api/movements", params: { year: "nope" }
    assert_equal today.year, response.parsed_body.dig("contribution", "year")

    delete "/api/movements/#{newest_id}"
    assert_response :no_content
    get "/api/movements"
    assert_equal 10, response.parsed_body.dig("contribution", "counts", today.iso8601)
    assert_not_includes response.parsed_body["latest"].map { |row| row["id"] }, newest_id

    sign_in_owner(email: "dashboard-other@example.com", company_code: "dashboard02")
    get "/api/movements"
    assert_equal [], response.parsed_body["latest"]
    assert_equal [today.year], response.parsed_body.dig("contribution", "years")
    assert_equal({}, response.parsed_body.dig("contribution", "counts"))
  end

  test "ダッシュボードは発注点未満の保管場所だけ返す" do
    sign_in_owner
    south = create_name("/api/storage_locations", "storage_location", "南倉庫")
    north = create_name("/api/storage_locations", "storage_location", "北倉庫")
    west = create_name("/api/storage_locations", "storage_location", "西倉庫")
    gloves = create_item("ゴム手袋L", "標準", 100)
    spare = create_item("単3電池", "標準", 50)
    Item.find(gloves).update!(reorder_point: 5, unit: "箱", barcode: "TEBUKURO-L")
    post "/api/movements", params: inbound_params(gloves, south, "3"), as: :json
    assert_response :created
    post "/api/movements", params: inbound_params(gloves, north, "5"), as: :json
    assert_response :created
    post "/api/movements", params: inbound_params(spare, south, "1"), as: :json
    assert_response :created

    get "/api/movements"
    assert_response :success
    assert_equal [
      {
        "item_id" => gloves,
        "storage_location_id" => south,
        "item_name" => "ゴム手袋L",
        "storage_location_name" => "南倉庫",
        "unit" => "箱",
        "quantity" => "3",
        "reorder_point" => "5",
        "barcode" => "TEBUKURO-L"
      },
      {
        "item_id" => gloves,
        "storage_location_id" => west,
        "item_name" => "ゴム手袋L",
        "storage_location_name" => "西倉庫",
        "unit" => "箱",
        "quantity" => "0",
        "reorder_point" => "5",
        "barcode" => "TEBUKURO-L"
      }
    ], response.parsed_body["shortages"]
  end

  test "在庫一覧は物品と保管場所の今の残りを返す" do
    sign_in_owner
    department = create_name("/api/departments", "department", "特養")
    south = create_name("/api/storage_locations", "storage_location", "南倉庫")
    north = create_name("/api/storage_locations", "storage_location", "北倉庫")
    gloves = create_item("ゴム手袋L", "標準", 100)
    spare = create_item("単3電池", "標準", 50)
    removed = create_item("廃番", "標準", 10)
    Item.find(gloves).update!(reorder_point: 5, unit: "箱")
    delete "/api/items/#{removed}"
    assert_response :no_content
    post "/api/movements", params: inbound_params(gloves, south, "3"), as: :json
    assert_response :created
    post "/api/movements", params: outbound_params(gloves, south, department, "1"), as: :json
    assert_response :created
    post "/api/movements", params: inbound_params(gloves, north, "5"), as: :json
    assert_response :created

    get "/api/stocks"
    assert_response :success
    today = Date.current.iso8601
    assert_equal [
      stock_row(gloves, north, "ゴム手袋L", "北倉庫", "箱", "5", "5", today),
      stock_row(gloves, south, "ゴム手袋L", "南倉庫", "箱", "2", "5", today),
      stock_row(spare, north, "単3電池", "北倉庫", "個", "0", nil, nil),
      stock_row(spare, south, "単3電池", "南倉庫", "個", "0", nil, nil)
    ], response.parsed_body["stocks"]

    sign_in_owner(email: "stock-other@example.com", company_code: "stock0002")
    get "/api/stocks"
    assert_equal [], response.parsed_body["stocks"]
  end

  test "在庫一覧は残っている記録の最終更新日を返す" do
    sign_in_owner
    department = create_name("/api/departments", "department", "特養")
    south = create_name("/api/storage_locations", "storage_location", "南倉庫")
    north = create_name("/api/storage_locations", "storage_location", "北倉庫")
    gloves = create_item("ゴム手袋L", "標準", 100)
    older = Date.current - 2
    newer = Date.current - 1
    post "/api/movements", params: inbound_params(gloves, south, "3").merge(occurred_on: older.iso8601), as: :json
    assert_response :created
    post "/api/movements", params: outbound_params(gloves, south, department, "1").merge(occurred_on: newer.iso8601), as: :json
    assert_response :created
    outbound_id = response.parsed_body.dig("movements", 0, "id")
    post "/api/movements", params: trouble_params(gloves, "shortage", "1").merge(occurred_on: Date.current.iso8601), as: :json
    assert_response :created
    trouble_id = response.parsed_body.dig("movements", 0, "id")

    get "/api/stocks"
    assert_response :success
    south_row = response.parsed_body["stocks"].find { |row| row["storage_location_id"] == south }
    north_row = response.parsed_body["stocks"].find { |row| row["storage_location_id"] == north }
    assert_equal Date.current.iso8601, south_row["last_occurred_on"]
    assert_equal Date.current.iso8601, north_row["last_occurred_on"]

    delete "/api/movements/#{trouble_id}"
    assert_response :no_content
    get "/api/stocks"
    south_row = response.parsed_body["stocks"].find { |row| row["storage_location_id"] == south }
    north_row = response.parsed_body["stocks"].find { |row| row["storage_location_id"] == north }
    assert_equal newer.iso8601, south_row["last_occurred_on"]
    assert_nil north_row["last_occurred_on"]

    delete "/api/movements/#{outbound_id}"
    assert_response :no_content
    get "/api/stocks"
    south_row = response.parsed_body["stocks"].find { |row| row["storage_location_id"] == south }
    assert_equal older.iso8601, south_row["last_occurred_on"]
  end

  test "棚卸しは日付時点の残りと実数の差を記録する" do
    sign_in_owner
    department = create_name("/api/departments", "department", "特養")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    yesterday = Date.current - 1
    today = Date.current

    post "/api/movements", params: inbound_params(item, location, "20").merge(occurred_on: yesterday.iso8601), as: :json
    assert_response :created
    post "/api/movements", params: outbound_params(item, location, department, "5"), as: :json
    assert_response :created
    assert_equal "15", stock_quantity(item, location)

    get "/api/movements/context", params: { item_id: item, storage_location_id: location, occurred_on: yesterday.iso8601 }
    assert_response :success
    assert_equal "20", response.parsed_body["balance_on"]
    assert_equal "15", response.parsed_body["current_quantity"]

    post "/api/movements", params: stocktake_params(item, location, "15", today), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "手袋（倉庫南）の実数は、この日付の残りと同じです。"

    post "/api/movements", params: stocktake_params(item, location, "18", yesterday), as: :json
    assert_response :created
    assert_equal [], response.parsed_body["warnings"]
    line = response.parsed_body["movements"][0]
    assert_equal "stocktake", line["kind"]
    assert_equal "-2", line["quantity"]
    assert_equal 132, line["unit_price"]
    assert_equal 264, line["tax_included_amount"]
    assert_equal 240, line["tax_excluded_amount"]
    assert_equal 24, line["tax_amount"]
    assert_nil line["department_id"]
    assert_nil line["purpose_id"]
    assert_equal "13", stock_quantity(item, location)

    get "/api/movements/history", params: { kind: "stocktake" }
    assert_response :success
    entry = response.parsed_body["entries"].find { |row| row["quantity"] == "-2" }
    assert_equal "18", entry["balance"]
    assert_equal 264, entry["tax_included_amount"]
    assert_nil entry["department_name"]
    assert_nil entry["purpose_name"]

    get "/api/stocks"
    assert_response :success
    stock = response.parsed_body["stocks"].find { |row| row["item_id"] == item && row["storage_location_id"] == location }
    assert_equal "13", stock["quantity"]

    post "/api/movements", params: stocktake_params(item, location, "0", yesterday), as: :json
    assert_response :created
    warning = response.parsed_body["warnings"].first
    assert_includes warning, "手袋（倉庫南）の在庫が不足します"
    assert_includes warning, "-5"
    assert_equal "-18", response.parsed_body.dig("movements", 0, "quantity")
    assert_equal "-5", stock_quantity(item, location)

    post "/api/movements", params: {
      kind: "stocktake",
      occurred_on: today.iso8601,
      lines: [
        { item_id: item, storage_location_id: location, quantity: "1" },
        { item_id: item, storage_location_id: location, quantity: "1" }
      ]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "棚卸しは1件につき1つの物品です"

    post "/api/movements", params: stocktake_params(item, location, "1", today).merge(lines: [{ item_id: item, storage_location_id: location, quantity: "1", department_id: department }]), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "部署は出庫だけに記録します"

    post "/api/movements", params: stocktake_params(item, location, "1", today).merge(lines: [{ item_id: item, storage_location_id: location, quantity: "1", purpose_id: department }]), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "用途は出庫だけに記録します"
  end

  test "発注点未満へ変わった記録だけ通知し、送信失敗でも記録は残る" do
    sign_in_owner(email: "alert-owner@example.com", company_code: "alert0001")
    department = create_name("/api/departments", "department", "特養")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    post "/api/movements", params: inbound_params(item, location, "6"), as: :json
    assert_response :created
    update_reorder_point(item, "5")

    with_alerts do |sent|
      post "/api/movements", params: outbound_params(item, location, department, "1"), as: :json
      assert_response :created
      assert_equal [], sent
    end

    with_alerts do |sent|
      post "/api/movements", params: outbound_params(item, location, department, "1"), as: :json
      assert_equal ["手袋　倉庫南　残り4個　発注点5個"], sent
    end

    with_alerts do |sent|
      post "/api/movements", params: outbound_params(item, location, department, "1"), as: :json
      assert_equal [], sent
    end

    post "/api/movements", params: inbound_params(item, location, "2"), as: :json
    assert_response :created
    with_alerts do |sent|
      post "/api/movements", params: outbound_params(item, location, department, "1"), as: :json
      assert_equal ["手袋　倉庫南　残り4個　発注点5個"], sent
    end

    with_alerts do |sent|
      update_reorder_point(item, "3")
      assert_equal [], sent
    end

    with_alerts do |sent|
      update_reorder_point(item, "5")
      assert_equal ["手袋　倉庫南　残り4個　発注点5個"], sent
    end

    post "/api/movements", params: inbound_params(item, location, "2"), as: :json
    assert_response :created
    before_count = Movement.count
    with_alert_failure do
      post "/api/movements", params: outbound_params(item, location, department, "2"), as: :json
    end
    assert_response :created
    assert_equal before_count + 1, Movement.count
  end

  test "記録を消して発注点未満になったら通知する" do
    sign_in_owner(email: "alert-delete@example.com", company_code: "alert0002")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("手袋", "標準", 120)
    post "/api/movements", params: inbound_params(item, location, "6"), as: :json
    movement_id = response.parsed_body.dig("movements", 0, "id")
    update_reorder_point(item, "5")

    with_alerts do |sent|
      delete "/api/movements/#{movement_id}"
      assert_response :no_content
      assert_equal ["手袋　倉庫南　残り0個　発注点5個"], sent
    end
  end

  test "同じ端末の通知先はログイン中のアカウントに付け替える" do
    sign_in_owner(email: "push-owner@example.com", company_code: "push0001")
    get "/api/push_subscription"
    assert_response :success
    expected_key = ENV["VAPID_PUBLIC_KEY"].presence
    if expected_key.nil?
      assert_nil response.parsed_body["public_key"]
    else
      assert_equal expected_key, response.parsed_body["public_key"]
    end

    post "/api/push_subscription", params: { endpoint: "https://push.example/one", p256dh: "key", auth: "auth" }, as: :json
    assert_response :no_content
    owner = User.find_by!(email: "push-owner@example.com")
    assert_equal owner.id, PushSubscription.find_by!(endpoint: "https://push.example/one").user_id

    recorder_id = issue("recorder", "record001")
    delete "/api/session"
    post "/api/session", params: { company_code: "push0001", login_id: "record001", password: "password12" }, as: :json
    assert_response :success
    post "/api/push_subscription", params: { endpoint: "https://push.example/one", p256dh: "next", auth: "next" }, as: :json
    assert_response :no_content
    subscription = PushSubscription.find_by!(endpoint: "https://push.example/one")
    assert_equal recorder_id, subscription.user_id
    assert_equal "next", subscription.p256dh
    assert_equal 1, PushSubscription.count

    post "/api/push_subscription", params: { endpoint: "", p256dh: "", auth: "" }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "通知の登録内容が不足しています"
  end

  private

  def sign_in_owner(email: "movement-owner@example.com", company_code: "movement01")
    ActionMailer::Base.deliveries.clear
    User.invite!(email: email)
    mail = ActionMailer::Base.deliveries.last
    body = mail.text_part ? mail.text_part.decoded : mail.body.decoded
    token = CGI.unescape(body[/invitation_token=([^&\s]+)/, 1])
    put "/api/invitation", params: {
      invitation_token: token,
      company_code: company_code,
      password: "password12",
      password_confirmation: "password12"
    }, as: :json
    assert_response :success
  end

  def issue(role, login_id)
    post "/api/accounts", params: {
      role: role,
      login_id: login_id,
      password: "password12",
      password_confirmation: "password12"
    }, as: :json
    assert_response :created
    response.parsed_body.dig("account", "id")
  end

  def staff_login(login_id)
    { company_code: "movement01", login_id: login_id, password: "password12" }
  end

  def create_name(path, key, name)
    post path, params: { name: name }, as: :json
    assert_response :created
    response.parsed_body.dig(key, "id")
  end

  def create_item(name, tax_name, unit_price)
    company = User.order(:id).last.company
    post "/api/items", params: {
      name: name,
      kind: "consumable",
      unit: "個",
      tax_rate_name_id: company.tax_rate_names.find_by!(name: tax_name).id,
      unit_price: unit_price
    }, as: :json
    assert_response :created
    response.parsed_body.dig("item", "id")
  end

  def with_alerts
    sent = []
    singleton = PushDelivery.singleton_class
    original = PushDelivery.method(:send_bodies)
    singleton.define_method(:send_bodies) { |_company, bodies| sent.concat(bodies) }
    yield sent
  ensure
    singleton.define_method(:send_bodies, original)
  end

  def with_alert_failure
    singleton = PushDelivery.singleton_class
    original = PushDelivery.method(:send_bodies)
    singleton.define_method(:send_bodies) { |*| raise "届かない" }
    yield
  ensure
    singleton.define_method(:send_bodies, original)
  end

  def update_reorder_point(item_id, reorder_point)
    item = Item.find(item_id)
    patch "/api/items/#{item_id}", params: {
      name: item.name,
      kind: item.kind,
      unit: item.unit,
      tax_rate_name_id: item.tax_rate_name_id,
      unit_price: item.unit_price,
      reorder_point: reorder_point
    }, as: :json
    assert_response :success
  end

  def outbound_params(item, location, department, quantity)
    {
      kind: "outbound",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, department_id: department, quantity: quantity }]
    }
  end

  def inbound_params(item, location, quantity)
    {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, quantity: quantity }]
    }
  end

  def stock_row(item, location, item_name, location_name, unit, quantity, reorder_point, last_occurred_on)
    {
      "item_id" => item,
      "storage_location_id" => location,
      "item_name" => item_name,
      "storage_location_name" => location_name,
      "unit" => unit,
      "quantity" => quantity,
      "reorder_point" => reorder_point,
      "last_occurred_on" => last_occurred_on
    }
  end

  def stock_quantity(item, location)
    get "/api/stock", params: { item_id: item, storage_location_id: location }
    assert_response :success
    response.parsed_body["quantity"]
  end

  def trouble_params(item, reason, quantity)
    {
      kind: "trouble",
      occurred_on: Date.current.iso8601,
      trouble_reason: reason,
      lines: [{ item_id: item, quantity: quantity }]
    }
  end

  def reduction_params(source_id, item, location, quantity)
    {
      kind: "stock_reduction",
      occurred_on: Date.current.iso8601,
      source_movement_id: source_id,
      lines: [{ item_id: item, storage_location_id: location, quantity: quantity }]
    }
  end

  def stocktake_params(item, location, quantity, date)
    {
      kind: "stocktake",
      occurred_on: date.iso8601,
      lines: [{ item_id: item, storage_location_id: location, quantity: quantity }]
    }
  end

  def outbound_params(item, location, department, quantity)
    {
      kind: "outbound",
      occurred_on: Date.current.iso8601,
      lines: [{
        item_id: item,
        storage_location_id: location,
        department_id: department,
        quantity: quantity
      }]
    }
  end
end
