require "test_helper"

class CsrfTest < ActionDispatch::IntegrationTest
  setup do
    @previous = ApplicationController.allow_forgery_protection
    ApplicationController.allow_forgery_protection = true
  end

  teardown do
    ApplicationController.allow_forgery_protection = @previous
  end

  test "CSRFトークンなしの更新は拒否する" do
    post "/api/session", params: { email: "owner@example.com", password: "password12" }, as: :json
    assert_response :forbidden
    assert_includes response.parsed_body["errors"], "ページを再読み込みして、もう一度操作してください"
  end

  test "CSRFトークンがあれば更新できる" do
    get "/api/csrf"
    assert_response :success
    token = response.parsed_body["csrf_token"]
    assert token.present?

    post "/api/session",
      params: { email: "nobody@example.com", password: "password12" },
      headers: { "X-CSRF-Token" => token },
      as: :json
    assert_response :unauthorized
  end
end
