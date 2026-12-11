require "test_helper"

class CatalogsTest < ActionDispatch::IntegrationTest
  test "部署と用途と職員は、空白を除いた有効な名前だけを重複禁止にする" do
    sign_in_owner
    catalogs.each do |path, key, name, duplicate_message|
      post path, params: { name: "  #{name}  " }, as: :json
      assert_response :created
      assert_equal name, response.parsed_body.dig(key, "name")
      record_id = response.parsed_body.dig(key, "id")

      post path, params: { name: name }, as: :json
      assert_response :unprocessable_entity
      assert_includes response.parsed_body["errors"], duplicate_message

      delete "#{path}/#{record_id}"
      assert_response :no_content
      post path, params: { name: name }, as: :json
      assert_response :created
    end

    post "/api/departments", params: { name: "南 病棟" }, as: :json
    assert_response :created
    assert_equal "南 病棟", response.parsed_body.dig("department", "name")
  end

  test "用途名は30文字まで保存できる" do
    sign_in_owner
    post "/api/purposes", params: { name: "あ" * 30 }, as: :json
    assert_response :created

    post "/api/purposes", params: { name: "あ" * 31 }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "用途名は30文字以内で入力してください"
    assert_equal 1, Purpose.count
  end

  test "部署名は30文字まで保存できる" do
    sign_in_owner
    post "/api/departments", params: { name: "あ" * 30 }, as: :json
    assert_response :created

    post "/api/departments", params: { name: "あ" * 31 }, as: :json
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "部署名は30文字以内で入力してください"
    assert_equal 1, Department.count
  end

  private

  def catalogs
    [
      ["/api/departments", "department", "南病棟", "この部署名はすでに使われています"],
      ["/api/purposes", "purpose", "日常", "この用途名はすでに使われています"],
      ["/api/staff_members", "staff_member", "山田", "この職員名はすでに使われています"]
    ]
  end

  def sign_in_owner
    ActionMailer::Base.deliveries.clear
    User.invite!(email: "catalog-owner@example.com")
    mail = ActionMailer::Base.deliveries.last
    body = mail.text_part ? mail.text_part.decoded : mail.body.decoded
    token = CGI.unescape(body[/invitation_token=([^&\s]+)/, 1])
    put "/api/invitation", params: {
      invitation_token: token,
      company_code: "catalog001",
      password: "password12",
      password_confirmation: "password12"
    }, as: :json
    assert_response :success
  end
end
