# 同じ IP からの短い繰り返しを止める。アカウントごとの追加制限はしない。
# 本番の記録先は Solid Cache。開発はメモリ。
class RequestThrottle
  MESSAGE = "リクエストが多すぎます。しばらくしてから再度お試しください"
  WINDOW = 15.minutes
  LIMITS = { login: 40, password: 10, invitation: 10 }.freeze

  class << self
    def exceeded?(action, ip:)
      limit = LIMITS.fetch(action.to_sym)
      count = cache.increment(cache_key(action, ip), 1, expires_in: WINDOW, initial: 1)
      (count || 1) > limit
    end

    def cache
      @cache || Rails.cache
    end

    def cache=(store)
      @cache = store
    end

    def reset!
      @cache = nil
    end

    private

    def cache_key(action, ip)
      "request-throttle:#{action}:#{ip}"
    end
  end
end
