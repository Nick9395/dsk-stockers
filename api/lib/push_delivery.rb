# 保存が終わったリクエストの中で送る。失敗しても記録は残す。鍵が無いときは何もしない。
module PushDelivery
  module_function

  def send_bodies(company, bodies)
    public_key = ENV["VAPID_PUBLIC_KEY"].to_s
    private_key = ENV["VAPID_PRIVATE_KEY"].to_s
    return if public_key.empty? || private_key.empty?

    subscriptions = PushSubscription.joins(user: :membership).where(memberships: { company_id: company.id })
    bodies.each do |body|
      subscriptions.find_each do |subscription|
        send_one(subscription, body, public_key, private_key)
      end
    end
  end

  def send_one(subscription, body, public_key, private_key)
    Webpush.payload_send(
      message: { title: "通知", body: body, url: "/home" }.to_json,
      endpoint: subscription.endpoint,
      p256dh: subscription.p256dh,
      auth: subscription.auth,
      vapid: {
        subject: ENV.fetch("VAPID_SUBJECT", "mailto:notifications@dsk-stockers.local"),
        public_key: public_key,
        private_key: private_key
      }
    )
  rescue Webpush::ExpiredSubscription, Webpush::InvalidSubscription
    subscription.destroy
  rescue StandardError => error
    Rails.logger.warn("発注点の通知を送れませんでした: #{error.class}")
  end
end
