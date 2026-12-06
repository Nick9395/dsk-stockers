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
      trouble_reason: "shortage",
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
    assert_equal "shortage", first["trouble_reason"]
    second = body["movements"][1]
    assert_equal 198, second["tax_included_amount"]
    assert_equal 180, second["tax_excluded_amount"]
    assert_equal 18, second["tax_amount"]

    get "/api/movements/history"
    assert_response :success
    history_line = response.parsed_body["entries"].find { |entry| entry["entry_type"] == "movement" && entry["quantity"] == "2" }
    assert_equal 132, history_line["unit_price"]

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
    assert_includes response.parsed_body["errors"], "1行目の物品を選択してください"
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
    assert_includes response.parsed_body["errors"], "1行目の数量は0より大きく、小数第3位までの数で入力してください"

    post "/api/movements", params: inbound_params(item, location, "1.2345"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "1行目の数量は0より大きく、小数第3位までの数で入力してください"

    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
      lines: [{ item_id: item, storage_location_id: location, department_id: department, quantity: "1" }]
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "1行目の部署は出庫だけに記録します"

    post "/api/movements", params: outbound_params(item, location, department, "1").merge(supplier_name: "山田商店"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "仕入先と納品トラブルは入庫だけに記録します"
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
    assert_includes response.parsed_body["errors"], "1行目の税抜単価は0以上99999999以下の整数で入力してください"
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
    assert_includes response.parsed_body["errors"], "1行目の物品を選択してください"
    assert_equal 0, Movement.count

    delete "/api/storage_locations/#{location}"
    assert_response :no_content
    post "/api/movements", params: inbound_params(spare, location, "1"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "1行目の保管場所を選択してください"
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

  def inbound_params(item, location, quantity)
    {
      kind: "inbound",
      occurred_on: Date.current.iso8601,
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
