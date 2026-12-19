class Api::ItemsController < ApplicationController
  before_action :require_active_user
  before_action :require_master_editor, except: [:index, :show]

  def index
    items = current_user.company.items.active.includes(:tax_rate_name).order(:name, :id)
    render json: {
      items: items.map { |item| item_json(item) },
      limit: Item.limit,
      active_count: items.size
    }
  end

  def show
    item = find_item
    render json: { item: item_json(item) } if item
  end

  def create
    item = nil
    messages = []
    begin
      current_user.company.with_lock do
        if current_user.company.items.active.count >= Item.limit
          messages = ["物品は#{Item.limit}件までです"]
          next
        end

        item = current_user.company.items.build(item_attributes)
        unless item.save
          messages = item.errors.map(&:full_message)
          item = nil
        end
      end
    rescue ActiveRecord::RecordNotUnique => error
      item = nil
      messages = [Item.unique_error_message(error)]
    end

    if item
      notify_reorder_point(item, nil)
      render json: { item: item_json(item) }, status: :created
    else
      render_errors(messages)
    end
  end

  def update
    item = find_item
    return unless item

    before_point = item.reorder_point
    item.assign_attributes(item_attributes)
    if item.save
      notify_reorder_point(item, before_point)
      render json: { item: item_json(item) }
    else
      render_errors(item.errors.map(&:full_message))
    end
  rescue ActiveRecord::RecordNotUnique => error
    render_errors([Item.unique_error_message(error)])
  end

  def destroy
    item = find_item
    return unless item

    item.update!(deleted_at: Time.current)
    head :no_content
  end

  private

  def notify_reorder_point(item, before_point)
    return if before_point == item.reorder_point

    pairs = item.company.storage_locations.active.map do |location|
      quantity = StockBalance.for(item.company, item.id, location.id)
      {
        item: item,
        location: location,
        before_quantity: quantity,
        before_point: before_point,
        after_quantity: quantity,
        after_point: item.reorder_point
      }
    end
    ReorderAlert.deliver(item.company, ReorderAlert.crossed(pairs))
  end

  def find_item
    item = current_user.company.items.active.find_by(id: params[:id])
    unless item
      render_errors(["物品が見つかりません"], status: :not_found)
      return nil
    end
    item
  end

  def item_attributes
    {
      name: params[:name],
      kind: params[:kind],
      unit: params[:unit],
      tax_rate_name_id: params[:tax_rate_name_id],
      unit_price: params[:unit_price],
      reorder_point: params[:reorder_point],
      category: params[:category],
      management_number: params[:management_number],
      barcode: params[:barcode],
      note: params[:note]
    }
  end

  def item_json(item)
    {
      id: item.id,
      name: item.name,
      kind: item.kind,
      unit: item.unit,
      tax_rate_name_id: item.tax_rate_name_id,
      tax_rate_name: item.tax_rate_name.name,
      unit_price: item.unit_price,
      reorder_point: decimal_text(item.reorder_point),
      category: item.category,
      management_number: item.management_number,
      barcode: item.barcode,
      note: item.note
    }
  end

  def decimal_text(value)
    return nil if value.nil?

    value.to_s("F").sub(/\.0+\z/, "").sub(/(\.\d*?)0+\z/, "\\1")
  end
end
