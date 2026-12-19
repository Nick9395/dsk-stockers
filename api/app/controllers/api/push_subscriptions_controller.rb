class Api::PushSubscriptionsController < ApplicationController
  before_action :require_active_user

  def show
    render json: { public_key: ENV["VAPID_PUBLIC_KEY"].presence }
  end

  def create
    endpoint = params[:endpoint].to_s
    p256dh = params[:p256dh].to_s
    auth = params[:auth].to_s
    if endpoint.blank? || p256dh.blank? || auth.blank?
      return render_errors(["通知の登録内容が不足しています"])
    end

    subscription = PushSubscription.find_or_initialize_by(endpoint: endpoint)
    subscription.user = current_user
    subscription.p256dh = p256dh
    subscription.auth = auth
    if subscription.save
      head :no_content
    else
      render_errors(subscription.errors.map(&:full_message))
    end
  end
end
