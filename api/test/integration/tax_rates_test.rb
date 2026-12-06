require "test_helper"

class TaxRatesTest < ActionDispatch::IntegrationTest
  test "会社には初期税率があり、名前と適用日を追加できる" do
    accept_owner("tax-owner@example.com", "taxrate01")
    get "/api/tax_rate_names"
    assert_response :success
    names = response.parsed_body["tax_rate_names"].map { |row| row["name"] }
    assert_equal ["標準", "軽減", "税なし"].sort, names.sort
    assert_equal [10], rates_for("taxrate01", "標準")
    assert_equal [8], rates_for("taxrate01", "軽減")
    assert_equal [0], rates_for("taxrate01", "税なし")

    post "/api/tax_rates", params: { name: " サービス ", rate: "5", effective_on: Date.current.iso8601 }, as: :json
    assert_response :created
    service_id = response.parsed_body.dig("tax_rate", "tax_rate_name_id")
    assert_equal "サービス", response.parsed_body.dig("tax_rate", "name")
    assert_equal 5, response.parsed_body.dig("tax_rate", "rate")

    post "/api/tax_rates", params: { name: "サービス", rate: "8", effective_on: "2099-04-01" }, as: :json
    assert_response :created
    post "/api/tax_rates", params: { name: "サービス", rate: "9", effective_on: Date.current.iso8601 }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この適用日の税率はすでにあります"
    post "/api/tax_rates", params: { name: "", rate: "1", effective_on: Date.current.iso8601 }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "税率名を入力してください"
    post "/api/tax_rates", params: { name: "高すぎ", rate: "101", effective_on: Date.current.iso8601 }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "税率は0以上100以下の整数で入力してください"

    get "/api/tax_quote", params: { tax_rate_name_id: service_id, unit_price: "100", on: Date.current.iso8601 }
    assert_response :success
    assert_equal 105, response.parsed_body["included_unit_price"]
    assert_equal 5, response.parsed_body["rate"]
    get "/api/tax_quote", params: { tax_rate_name_id: service_id, unit_price: "100", on: "2099-04-01" }
    assert_response :success
    assert_equal 108, response.parsed_body["included_unit_price"]
    assert_equal 8, response.parsed_body["rate"]
    get "/api/tax_quote", params: { tax_rate_name_id: service_id, unit_price: "100", on: "2019-09-30" }
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この日付の税率が設定されていません"
  end

  test "税率の変更はこれから先の記録にだけ効く" do
    accept_owner("tax-change@example.com", "taxrate02")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("taxrate02", "手袋", "標準", 100)
    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :created
    first = response.parsed_body.dig("movements", 0)
    assert_equal 110, first["unit_price"]
    assert_equal 10, first["tax_rate"]
    assert_equal "標準", first["tax_category"]

    rate = Company.find_by!(code: "taxrate02").tax_rate_names.find_by!(name: "標準").tax_rates.find_by!(effective_on: Date.new(2019, 10, 1))
    patch "/api/tax_rates/#{rate.id}", params: { rate: "20", effective_on: "2019-10-01" }, as: :json
    assert_response :success
    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :created
    second = response.parsed_body.dig("movements", 0)
    assert_equal 120, second["unit_price"]
    assert_equal 20, second["tax_rate"]

    get "/api/movements"
    saved = response.parsed_body["inbound"].find { |row| row["id"] == first["id"] }
    assert_equal 110, saved["unit_price"]
    assert_equal 10, saved["tax_rate"]
    assert_equal "標準", saved["tax_category"]
  end

  test "名前を変えても過去の記録は元の名前のまま" do
    accept_owner("tax-rename@example.com", "taxrate03")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("taxrate03", "手袋", "標準", 100)
    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :created
    movement_id = response.parsed_body.dig("movements", 0, "id")

    tax_name = Company.find_by!(code: "taxrate03").tax_rate_names.find_by!(name: "標準")
    patch "/api/tax_rate_names/#{tax_name.id}", params: { name: " 通常 " }, as: :json
    assert_response :success
    assert_equal "通常", response.parsed_body.dig("tax_rate_name", "name")
    patch "/api/tax_rate_names/#{tax_name.id}", params: { name: "軽減" }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この税率名はすでに使われています"

    get "/api/items/#{item}"
    assert_equal "通常", response.parsed_body.dig("item", "tax_rate_name")
    get "/api/movements"
    saved = response.parsed_body["inbound"].find { |row| row["id"] == movement_id }
    assert_equal "標準", saved["tax_category"]
  end

  test "物品が使っている名前の最後の行は削除できない" do
    accept_owner("tax-delete@example.com", "taxrate04")
    create_item("taxrate04", "手袋", "標準", 100)
    standard = Company.find_by!(code: "taxrate04").tax_rate_names.find_by!(name: "標準")
    delete "/api/tax_rates/#{standard.tax_rates.first.id}"
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この税率は物品が使っているため削除できません"

    post "/api/tax_rates", params: { name: "標準", rate: "12", effective_on: "2099-10-01" }, as: :json
    assert_response :created
    extra_id = response.parsed_body.dig("tax_rate", "id")
    delete "/api/tax_rates/#{extra_id}"
    assert_response :no_content
    assert_equal 1, standard.tax_rates.reload.count

    exempt = Company.find_by!(code: "taxrate04").tax_rate_names.find_by!(name: "税なし")
    delete "/api/tax_rates/#{exempt.tax_rates.first.id}"
    assert_response :no_content
    assert_nil Company.find_by!(code: "taxrate04").tax_rate_names.find_by(name: "税なし")
  end

  test "記録者は税率を変更できず、別の会社の税率は見えない" do
    accept_owner("tax-private@example.com", "taxrate05")
    post "/api/tax_rates", params: { name: "サービス", rate: "5", effective_on: Date.current.iso8601 }, as: :json
    assert_response :created
    service_id = response.parsed_body.dig("tax_rate", "tax_rate_name_id")
    rate_id = response.parsed_body.dig("tax_rate", "id")
    issue("recorder", "record001")

    delete "/api/session"
    post "/api/session", params: staff_login("taxrate05", "record001"), as: :json
    assert_response :success
    post "/api/tax_rates", params: { name: "勝手", rate: "1", effective_on: Date.current.iso8601 }, as: :json
    assert_response :forbidden
    get "/api/tax_rate_names"
    assert_response :forbidden
    get "/api/tax_quote", params: { tax_rate_name_id: service_id, unit_price: "100" }
    assert_response :success
    assert_equal 105, response.parsed_body["included_unit_price"]

    accept_owner("tax-other@example.com", "taxrate06")
    get "/api/tax_rate_names"
    assert_response :success
    names = response.parsed_body["tax_rate_names"].map { |row| row["name"] }
    assert_not_includes names, "サービス"
    patch "/api/tax_rates/#{rate_id}", params: { rate: "1", effective_on: Date.current.iso8601 }, as: :json
    assert_response :not_found
    get "/api/tax_quote", params: { tax_rate_name_id: service_id, unit_price: "100" }
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "税区分を選択してください"
    delete "/api/tax_rates/#{rate_id}"
    assert_response :not_found
    post "/api/items", params: {
      name: "手袋",
      kind: "consumable",
      unit: "個",
      tax_rate_name_id: service_id
    }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "税区分を選択してください"
    assert_equal 0, Company.find_by!(code: "taxrate06").items.count
  end

  test "二つの適用日のあいだは、記録日以前でいちばん新しい税率を使う" do
    accept_owner("tax-between@example.com", "taxrate07")
    post "/api/tax_rates", params: { name: "サービス", rate: "5", effective_on: "2019-10-01" }, as: :json
    assert_response :created
    service_id = response.parsed_body.dig("tax_rate", "tax_rate_name_id")
    post "/api/tax_rates", params: { name: "サービス", rate: "8", effective_on: "2020-04-01" }, as: :json
    assert_response :created
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("taxrate07", "手袋", "サービス", 100)

    get "/api/tax_quote", params: { tax_rate_name_id: service_id, unit_price: "100", on: "2020-03-31" }
    assert_response :success
    assert_equal 105, response.parsed_body["included_unit_price"]
    assert_equal 5, response.parsed_body["rate"]

    post "/api/movements", params: {
      kind: "inbound",
      occurred_on: "2020-03-31",
      lines: [{ item_id: item, storage_location_id: location, quantity: "1" }]
    }, as: :json
    assert_response :created
    between = response.parsed_body.dig("movements", 0)
    assert_equal 105, between["unit_price"]
    assert_equal 5, between["tax_rate"]
    assert_equal 5, between["tax_amount"]

    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :created
    current = response.parsed_body.dig("movements", 0)
    assert_equal 108, current["unit_price"]
    assert_equal 8, current["tax_rate"]
  end

  test "今日を覆う行を消すと、その日付の記録は失敗する" do
    accept_owner("tax-gap@example.com", "taxrate08")
    location = create_name("/api/storage_locations", "storage_location", "倉庫南")
    item = create_item("taxrate08", "手袋", "標準", 100)
    post "/api/tax_rates", params: { name: "標準", rate: "12", effective_on: "2099-10-01" }, as: :json
    assert_response :created
    standard = Company.find_by!(code: "taxrate08").tax_rate_names.find_by!(name: "標準")
    covering = standard.tax_rates.find_by!(effective_on: Date.new(2019, 10, 1))
    delete "/api/tax_rates/#{covering.id}"
    assert_response :no_content

    post "/api/movements", params: inbound_params(item, location, "1"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この日付の税率が設定されていません"
    assert_equal [Date.new(2099, 10, 1)], standard.tax_rates.reload.map(&:effective_on)
  end

  test "税率の境界と不正な値を分ける" do
    accept_owner("tax-bounds@example.com", "taxrate09")
    post "/api/tax_rates", params: { name: "ゼロ", rate: "0", effective_on: Date.current.iso8601 }, as: :json
    assert_response :created
    post "/api/tax_rates", params: { name: "全部", rate: "100", effective_on: Date.current.iso8601 }, as: :json
    assert_response :created
    post "/api/tax_rates", params: { name: "小数", rate: "10.5", effective_on: Date.current.iso8601 }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "税率は0以上100以下の整数で入力してください"
    post "/api/tax_rates", params: { name: "日付なし", rate: "5", effective_on: "" }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "適用日を入力してください"
    post "/api/tax_rates", params: { name: "存在しない日", rate: "5", effective_on: "2019-02-31" }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "適用日を入力してください"
    post "/api/tax_rates", params: { name: "あ" * 50, rate: "5", effective_on: Date.current.iso8601 }, as: :json
    assert_response :created
    post "/api/tax_rates", params: { name: "あ" * 51, rate: "5", effective_on: Date.current.iso8601 }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "税率名は50文字以内で入力してください"
  end

  test "適用日を同じ名前の別の行と重ねられない" do
    accept_owner("tax-overlap@example.com", "taxrate10")
    post "/api/tax_rates", params: { name: "サービス", rate: "5", effective_on: Date.current.iso8601 }, as: :json
    assert_response :created
    post "/api/tax_rates", params: { name: "サービス", rate: "8", effective_on: "2099-04-01" }, as: :json
    assert_response :created
    later_id = response.parsed_body.dig("tax_rate", "id")
    patch "/api/tax_rates/#{later_id}", params: { rate: "8", effective_on: Date.current.iso8601 }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この適用日の税率はすでにあります"
  end

  test "削除した物品が使っている名前の最後の行は削除できない" do
    accept_owner("tax-soft@example.com", "taxrate11")
    post "/api/tax_rates", params: { name: "予備", rate: "3", effective_on: Date.current.iso8601 }, as: :json
    assert_response :created
    rate_id = response.parsed_body.dig("tax_rate", "id")
    item = create_item("taxrate11", "手袋", "予備", 100)
    delete "/api/items/#{item}"
    assert_response :no_content
    delete "/api/tax_rates/#{rate_id}"
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この税率は物品が使っているため削除できません"
    assert Company.find_by!(code: "taxrate11").tax_rate_names.find_by(name: "予備")
  end

  test "担当者は税率を追加できる" do
    accept_owner("tax-editor@example.com", "taxrate12")
    issue("editor", "editor0001")
    delete "/api/session"
    post "/api/session", params: staff_login("taxrate12", "editor0001"), as: :json
    assert_response :success
    post "/api/tax_rates", params: { name: "サービス", rate: "5", effective_on: Date.current.iso8601 }, as: :json
    assert_response :created
    assert_equal "サービス", response.parsed_body.dig("tax_rate", "name")
  end

  private

  def rates_for(code, name)
    Company.find_by!(code: code).tax_rate_names.find_by!(name: name).tax_rates.order(:effective_on).pluck(:rate)
  end

  def accept_owner(email, company_code)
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
  end

  def staff_login(company_code, login_id)
    { company_code: company_code, login_id: login_id, password: "password12" }
  end

  def create_name(path, key, name)
    post path, params: { name: name }, as: :json
    assert_response :created
    response.parsed_body.dig(key, "id")
  end

  def create_item(code, name, tax_name, unit_price)
    post "/api/items", params: {
      name: name,
      kind: "consumable",
      unit: "個",
      tax_rate_name_id: Company.find_by!(code: code).tax_rate_names.find_by!(name: tax_name).id,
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
end
