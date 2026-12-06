# 本番では、Cloudflare が Fly へ付けた秘密ヘッダーが一致する通信だけを受ける。
# 開発と、Fly の死活確認 /up には要求しない。
class OriginGuard
  HEALTH_PATH = "/up"
  RACK_HEADER = "HTTP_X_DSK_ORIGIN_TOKEN"
  BODY = { errors: ["この入口からは接続できません"] }.to_json

  def initialize(app, required: nil)
    @app = app
    @required = required
  end

  def call(env)
    return @app.call(env) unless required?(env)
    return @app.call(env) if token_ok?(env[RACK_HEADER].to_s)

    [ 403, { "content-type" => "application/json; charset=utf-8" }, [ BODY ] ]
  end

  private

  def required?(env)
    enforced = @required.nil? ? Rails.env.production? : @required
    enforced && env["PATH_INFO"] != HEALTH_PATH
  end

  def token_ok?(provided)
    expected = ENV["DSK_ORIGIN_TOKEN"].to_s
    return false if expected.empty? || provided.bytesize != expected.bytesize

    ActiveSupport::SecurityUtils.secure_compare(provided, expected)
  end
end
