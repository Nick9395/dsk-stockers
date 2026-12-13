class Api::StocksController < ApplicationController
  before_action :require_active_user

  def index
    render json: { stocks: StockList.for(current_user.company) }
  end

  def show
    item = current_user.company.items.active.find_by(id: params[:item_id])
    location = current_user.company.storage_locations.active.find_by(id: params[:storage_location_id])
    unless item && location
      return render_errors(["在庫の対象が見つかりません"], status: :not_found)
    end

    quantity = StockBalance.for(current_user.company, item.id, location.id)
    render json: { quantity: DecimalText.format(quantity) }
  end
end
