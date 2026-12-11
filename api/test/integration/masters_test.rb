require "test_helper"

class MastersTest < ActionDispatch::IntegrationTest
  test "担当者は物品と保管場所を登録でき、記録者は登録できない" do
    accept_owner("owner@example.com", "warehouse1")
    issue("editor", "editor0001")
    issue("recorder", "record001")

    delete "/api/session"
    post "/api/session", params: staff_login("record001"), as: :json
    assert_response :success
    post "/api/items", params: item_params("手袋"), as: :json
    assert_response :forbidden
    assert_includes response.parsed_body["errors"], "この操作は契約者と担当者だけが実行できます"
    post "/api/storage_locations", params: { name: "倉庫南" }, as: :json
    assert_response :forbidden

    delete "/api/session"
    post "/api/session", params: staff_login("editor0001"), as: :json
    assert_response :success

    post "/api/storage_locations", params: { name: " 倉庫南 " }, as: :json
    assert_response :created
    assert_equal "倉庫南", response.parsed_body.dig("storage_location", "name")

    post "/api/items", params: item_params(" 手袋 ", barcode: " 4901 "), as: :json
    assert_response :created
    body = response.parsed_body["item"]
    assert_equal "手袋", body["name"]
    assert_equal "consumable", body["kind"]
    assert_equal "個", body["unit"]
    assert_equal "標準", body["tax_rate_name"]
    assert_equal 120, body["unit_price"]
    assert_equal "1.5", body["reorder_point"]
    assert_equal "4901", body["barcode"]
    assert_nil body["category"]

    post "/api/items", params: item_params("手袋(1)", barcode: ""), as: :json
    assert_response :created
    post "/api/items", params: item_params("手袋 M"), as: :json
    assert_response :created
    post "/api/items", params: item_params("手袋"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この物品名はすでに使われています"
    post "/api/items", params: item_params("別の手袋", barcode: "4901"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "このバーコードはすでに使われています"
    post "/api/storage_locations", params: { name: "倉庫南" }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "この保管場所名はすでに使われています"
  end

  test "削除した物品は上限と名称の重複から外れ、別の会社は同じ名称を使える" do
    accept_owner("owner@example.com", "warehouse1")
    stub_const(Item, :LIMIT, 2) do
      post "/api/items", params: item_params("手袋"), as: :json
      assert_response :created
      first_id = response.parsed_body.dig("item", "id")
      post "/api/items", params: item_params("マスク"), as: :json
      assert_response :created
      post "/api/items", params: item_params("タオル"), as: :json
      assert_response :unprocessable_entity
      assert_includes response.parsed_body["errors"], "物品は2件までです"

      delete "/api/items/#{first_id}"
      assert_response :no_content
      post "/api/items", params: item_params("手袋"), as: :json
      assert_response :created
    end

    delete "/api/session"
    accept_owner("other@example.com", "warehouse2")
    post "/api/items", params: item_params("手袋"), as: :json
    assert_response :created
    post "/api/storage_locations", params: { name: "倉庫南" }, as: :json
    assert_response :created
  end

  test "単価と発注点の形式が違うと保存しない" do
    accept_owner("owner@example.com", "warehouse1")
    post "/api/items", params: item_params("手袋", unit_price: "120.5"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "税抜単価は0以上99999999以下の整数で入力してください"

    post "/api/items", params: item_params("手袋", reorder_point: "1.2345"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "発注点は0以上の数値で、小数は3桁までで入力してください"
    assert_equal 0, Item.count
  end

  test "物品名は50文字まで、保管場所名は30文字まで保存できる" do
    accept_owner("owner@example.com", "warehouse1")
    post "/api/items", params: item_params("あ" * 50), as: :json
    assert_response :created

    post "/api/items", params: item_params("あ" * 51), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "物品名は50文字以内で入力してください"
    assert_equal 1, Item.count

    post "/api/storage_locations", params: { name: "い" * 30 }, as: :json
    assert_response :created

    post "/api/storage_locations", params: { name: "い" * 31 }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "保管場所名は30文字以内で入力してください"
    assert_equal 1, StorageLocation.count
  end

  test "単位は12文字まで保存できる" do
    accept_owner("owner@example.com", "warehouse1")
    post "/api/items", params: item_params("手袋").merge(unit: "あ" * 12), as: :json
    assert_response :created

    post "/api/items", params: item_params("マスク").merge(unit: "あ" * 13), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "単位は12文字以内で入力してください"
    assert_equal 1, Item.count
  end

  private

  def accept_owner(email, company_code)
    ActionMailer::Base.deliveries.clear
    User.invite!(email: email)
    token = token_from_last_mail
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

  def staff_login(login_id)
    { company_code: "warehouse1", login_id: login_id, password: "password12" }
  end

  def item_params(name, barcode: nil, unit_price: "120", reorder_point: "1.5")
    {
      name: name,
      kind: "consumable",
      unit: "個",
      tax_rate_name_id: Company.order(:id).last.tax_rate_names.find_by!(name: "標準").id,
      unit_price: unit_price,
      reorder_point: reorder_point,
      category: " ",
      management_number: "",
      barcode: barcode,
      note: ""
    }
  end

  def token_from_last_mail
    mail = ActionMailer::Base.deliveries.last
    body = mail.text_part ? mail.text_part.decoded : mail.body.decoded
    escaped = body[/invitation_token=([^&\s]+)/, 1]
    assert escaped, body
    CGI.unescape(escaped)
  end
end
