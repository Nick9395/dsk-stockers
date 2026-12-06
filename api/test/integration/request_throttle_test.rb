require "test_helper"

class RequestThrottleTest < ActionDispatch::IntegrationTest
  setup do
    RequestThrottle.cache = ActiveSupport::Cache::MemoryStore.new
  end

  teardown do
    RequestThrottle.reset!
  end

  test "ログインは同じIPから15分に40回を超えると拒否する" do
    40.times do
      post "/api/session", params: { email: "nobody@example.com", password: "password12" },
        env: { "REMOTE_ADDR" => "203.0.113.10" }, as: :json
      assert_response :unauthorized
    end

    post "/api/session", params: { email: "nobody@example.com", password: "password12" },
      env: { "REMOTE_ADDR" => "203.0.113.10" }, as: :json
    assert_throttle
  end

  test "パスワード再設定の送信は同じIPから15分に10回を超えると拒否する" do
    10.times do
      post "/api/password", params: { email: "" }, env: { "REMOTE_ADDR" => "203.0.113.20" }, as: :json
      assert_response :unprocessable_entity
    end

    post "/api/password", params: { email: "" }, env: { "REMOTE_ADDR" => "203.0.113.21" }, as: :json
    assert_response :unprocessable_entity

    post "/api/password", params: { email: "" }, env: { "REMOTE_ADDR" => "203.0.113.20" }, as: :json
    assert_throttle
  end

  test "招待の受け入れは同じIPから15分に10回を超えると拒否する" do
    10.times do
      put "/api/invitation", params: { invitation_token: "missing" },
        env: { "REMOTE_ADDR" => "203.0.113.30" }, as: :json
      assert_response :unprocessable_entity
    end

    put "/api/invitation", params: { invitation_token: "missing" },
      env: { "REMOTE_ADDR" => "203.0.113.30" }, as: :json
    assert_throttle
  end

  private

  def assert_throttle
    assert_response :too_many_requests
    assert_equal [RequestThrottle::MESSAGE], response.parsed_body["errors"]
  end
end
