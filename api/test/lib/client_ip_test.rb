require "test_helper"

class ClientIpTest < ActiveSupport::TestCase
  test "本番は Cloudflare が伝えた利用者の IP を使う" do
    request = build_request("198.51.100.10", "203.0.113.4")
    assert_equal "198.51.100.10", ClientIp.choose(request, production: true)
  end

  test "開発は接続元の IP を使う" do
    request = build_request("198.51.100.10", "203.0.113.4")
    assert_equal "203.0.113.4", ClientIp.choose(request, production: false)
  end

  private

  def build_request(forwarded, remote)
    env = Rack::MockRequest.env_for(
      "/api/session",
      "REMOTE_ADDR" => remote,
      "HTTP_CF_CONNECTING_IP" => forwarded
    )
    ActionDispatch::Request.new(env)
  end
end
