require "test_helper"

class ItemRequestsTest < ActionDispatch::IntegrationTest
  test "バーコードは255文字まで保存し、256文字は切り捨てずに拒否する" do
    accept_owner("owner@example.com", "warehouse1")
    code = "A" * 255
    post "/api/items", params: item_params("手袋", barcode: code), as: :json
    assert_response :created
    assert_equal code, response.parsed_body.dig("item", "barcode")

    post "/api/items", params: item_params("マスク", barcode: "B" * 256), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "バーコードは255文字以内で入力してください"
    assert_equal 1, Item.count
  end

  test "記録者は依頼を出せて、担当者は通知を処理できる" do
    accept_owner("owner@example.com", "warehouse1")
    issue("editor", "editor0001")
    issue("recorder", "record001")
    post "/api/items", params: item_params("手袋"), as: :json
    item_id = response.parsed_body.dig("item", "id")

    delete "/api/session"
    post "/api/session", params: staff_login("editor0001"), as: :json
    post "/api/item_requests", params: request_params("other"), as: :json
    assert_response :forbidden

    delete "/api/session"
    post "/api/session", params: staff_login("record001"), as: :json
    post "/api/item_requests", params: { kind: "", requested_on: Date.current.iso8601, body: "" }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "要件を選んでください"

    post "/api/item_requests", params: request_params("unregistered_item", barcode: "4901234567890"), as: :json
    assert_response :created
    first_id = response.parsed_body.dig("item_request", "id")

    post "/api/item_requests", params: request_params("registered_barcode", barcode: "490111", item_id: item_id), as: :json
    assert_response :created

    post "/api/item_requests", params: request_params("other", body: "箱が足りない"), as: :json
    assert_response :created
    other_id = response.parsed_body.dig("item_request", "id")

    get "/api/item_requests"
    assert_response :success
    assert_equal 3, response.parsed_body["item_requests"].size

    post "/api/item_requests/#{other_id}/dismiss"
    assert_response :forbidden

    delete "/api/session"
    post "/api/session", params: staff_login("editor0001"), as: :json
    get "/api/item_requests"
    assert_equal 3, response.parsed_body["item_requests"].size

    patch "/api/items/#{item_id}", params: item_params("手袋", barcode: "490111"), as: :json
    assert_response :success
    get "/api/item_requests"
    kinds = response.parsed_body["item_requests"].map { |row| row["kind"] }
    assert_equal ["other", "unregistered_item"], kinds.sort

    post "/api/items", params: item_params("電池", barcode: "4901234567890"), as: :json
    assert_response :created
    get "/api/item_requests"
    assert_equal ["other"], response.parsed_body["item_requests"].map { |row| row["kind"] }

    post "/api/item_requests/#{other_id}/dismiss"
    assert_response :no_content
    get "/api/item_requests"
    assert_equal [], response.parsed_body["item_requests"]
    assert_equal first_id, ItemRequest.find(first_id).id
    assert_equal "completed", ItemRequest.find(first_id).status
  end

  test "依頼の入力が違うと保存せず、他人の依頼は取り下げできない" do
    accept_owner("owner@example.com", "warehouse1")
    issue("recorder", "record001")
    issue("recorder", "record002")
    post "/api/items", params: item_params("手袋"), as: :json
    item_id = response.parsed_body.dig("item", "id")

    delete "/api/session"
    post "/api/session", params: staff_login("record001"), as: :json
    post "/api/item_requests", params: request_params("other", body: "箱が足りない").merge(requested_on: (Date.current + 1).iso8601), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "日付は今日以前にしてください"

    post "/api/item_requests", params: request_params("other", body: "あ" * 101), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "内容は100文字以内で入力してください"

    post "/api/item_requests", params: request_params("registered_barcode", barcode: "490111", item_id: 0), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "物品を選び直してください"

    post "/api/item_requests", params: request_params("other", body: "箱が足りない"), as: :json
    assert_response :created
    request_id = response.parsed_body.dig("item_request", "id")

    delete "/api/session"
    post "/api/session", params: staff_login("record002"), as: :json
    post "/api/item_requests", params: request_params("withdrawal").merge(kind: "withdrawal", target_request_id: request_id, body: "不要になった"), as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "取り下げる依頼を選んでください"
    assert_equal "open", ItemRequest.find(request_id).status
    assert_equal item_id, Item.find(item_id).id
  end

  test "バーコードなしの登録依頼は、物品へバーコードを保存すると完了する" do
    accept_owner("owner@example.com", "warehouse1")
    issue("recorder", "record001")
    post "/api/items", params: item_params("手袋"), as: :json
    item_id = response.parsed_body.dig("item", "id")

    delete "/api/session"
    post "/api/session", params: staff_login("record001"), as: :json
    post "/api/item_requests", params: request_params("registered_barcode", item_id: item_id), as: :json
    assert_response :created
    request_id = response.parsed_body.dig("item_request", "id")

    delete "/api/session"
    post "/api/session", params: { email: "owner@example.com", password: "password12" }, as: :json
    patch "/api/items/#{item_id}", params: item_params("手袋", barcode: "490111"), as: :json
    assert_response :success
    get "/api/item_requests"
    assert_equal [], response.parsed_body["item_requests"]
    assert_equal "completed", ItemRequest.find(request_id).status
  end

  test "記録者は自分の依頼だけ見え、別の会社の依頼は見えない" do
    accept_owner("owner@example.com", "warehouse1")
    issue("recorder", "record001")
    issue("recorder", "record002")

    delete "/api/session"
    post "/api/session", params: staff_login("record001"), as: :json
    post "/api/item_requests", params: request_params("other", body: "自分の依頼"), as: :json
    assert_response :created
    first_id = response.parsed_body.dig("item_request", "id")

    delete "/api/session"
    post "/api/session", params: staff_login("record002"), as: :json
    post "/api/item_requests", params: request_params("other", body: "他人の依頼"), as: :json
    assert_response :created
    second_id = response.parsed_body.dig("item_request", "id")

    get "/api/item_requests"
    assert_equal [second_id], response.parsed_body["item_requests"].map { |row| row["id"] }
    get "/api/item_requests/#{second_id}"
    assert_response :success
    assert_equal "他人の依頼", response.parsed_body.dig("item_request", "body")
    get "/api/item_requests/#{first_id}"
    assert_response :not_found
    assert_includes response.parsed_body["errors"], "依頼が見つかりません"

    delete "/api/session"
    post "/api/session", params: staff_login("record001"), as: :json
    get "/api/item_requests"
    assert_equal [first_id], response.parsed_body["item_requests"].map { |row| row["id"] }

    delete "/api/session"
    accept_owner("other@example.com", "warehouse2")
    get "/api/item_requests"
    assert_equal [], response.parsed_body["item_requests"]
    get "/api/item_requests/#{first_id}"
    assert_response :not_found
    assert_includes response.parsed_body["errors"], "依頼が見つかりません"
  end

  test "依頼の取り下げは確認するまで残り、違うバーコードでは通知を消さない" do
    accept_owner("owner@example.com", "warehouse1")
    issue("recorder", "record001")
    post "/api/items", params: item_params("手袋"), as: :json
    item_id = response.parsed_body.dig("item", "id")

    delete "/api/session"
    post "/api/session", params: staff_login("record001"), as: :json
    post "/api/item_requests", params: request_params("registered_barcode", barcode: "REQUESTED", item_id: item_id), as: :json
    request_id = response.parsed_body.dig("item_request", "id")

    post "/api/item_requests", params: request_params("withdrawal").merge(kind: "withdrawal", target_request_id: request_id, body: "不要になった"), as: :json
    assert_response :created
    assert_equal "withdrawing", response.parsed_body.dig("item_request", "status")

    get "/api/item_requests"
    assert_equal "withdrawing", response.parsed_body["item_requests"].first["status"]

    delete "/api/session"
    post "/api/session", params: { email: "owner@example.com", password: "password12" }, as: :json
    patch "/api/items/#{item_id}", params: item_params("手袋", barcode: "OTHERCODE"), as: :json
    assert_response :success
    get "/api/item_requests"
    assert_equal 1, response.parsed_body["item_requests"].size

    post "/api/item_requests/#{request_id}/dismiss"
    assert_response :unprocessable_entity

    post "/api/item_requests/#{request_id}/confirm_withdrawal"
    assert_response :no_content
    get "/api/item_requests"
    assert_equal [], response.parsed_body["item_requests"]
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

  def item_params(name, barcode: nil)
    {
      name: name,
      kind: "consumable",
      unit: "個",
      tax_rate_name_id: Company.order(:id).last.tax_rate_names.find_by!(name: "標準").id,
      unit_price: "120",
      reorder_point: "1.5",
      category: " ",
      management_number: "",
      barcode: barcode,
      note: ""
    }
  end

  def request_params(kind, barcode: nil, item_id: nil, body: "")
    {
      kind: kind,
      requested_on: Date.current.iso8601,
      body: body,
      barcode: barcode,
      item_id: item_id,
      staff_member_id: ""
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
