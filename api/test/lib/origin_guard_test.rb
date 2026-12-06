require "test_helper"

class OriginGuardTest < ActiveSupport::TestCase
  TOKEN = "origin-token-for-test"

  setup do
    @previous = ENV["DSK_ORIGIN_TOKEN"]
    ENV["DSK_ORIGIN_TOKEN"] = TOKEN
    @app = ->(_env) { [200, {}, ["ok"]] }
    @guard = OriginGuard.new(@app, required: true)
  end

  teardown do
    ENV["DSK_ORIGIN_TOKEN"] = @previous
  end

  test "本番では秘密ヘッダーが一致する通信だけ通す" do
    status, = @guard.call(env_for("/api/me"))
    assert_equal 403, status

    status, = @guard.call(env_for("/api/me", TOKEN))
    assert_equal 200, status
  end

  test "死活確認は秘密ヘッダーがなくても通す" do
    status, = @guard.call(env_for("/up"))
    assert_equal 200, status
  end

  test "開発では秘密ヘッダーを要求しない" do
    guard = OriginGuard.new(@app, required: false)
    status, = guard.call(env_for("/api/me"))
    assert_equal 200, status
  end

  private

  def env_for(path, token = nil)
    env = Rack::MockRequest.env_for(path)
    env["HTTP_X_DSK_ORIGIN_TOKEN"] = token if token
    env
  end
end
