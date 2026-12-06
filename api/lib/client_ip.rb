# 連打の回数は利用者の IP で数える。
# 本番は Cloudflare が付ける CF-Connecting-IP を使う。Cloudflare 自身の IP では数えない。
module ClientIp
  module_function

  def from(request)
    choose(request, production: Rails.env.production?)
  end

  def choose(request, production:)
    forwarded = request.headers["CF-Connecting-IP"].to_s.strip
    return forwarded if production && forwarded.present?

    request.remote_ip
  end
end
