class Api::MovementsController < ApplicationController
  before_action :require_active_user
  before_action :require_inbound_editor, only: :create
  before_action :require_stocktake_editor, only: :create
  before_action :require_stock_reducer, only: :create

  def index
    company = current_user.company
    inbound = Movement.recent(company.movements.where(kind: "inbound"))
    outbound = Movement.recent(company.movements.where(kind: %w[outbound warehouse_return]))
    trouble = Movement.recent(company.movements.where(kind: %w[trouble stock_reduction]))
    reduced = Movement.reduced_quantities(company, trouble.select(&:reducible_reason?).map(&:id))
    summary = DashboardSummary.build(company: company, year: params[:year])
    render json: {
      inbound: inbound.map { |movement| movement_json(movement) },
      outbound: outbound.map { |movement| movement_json(movement) },
      trouble: trouble.map { |movement| movement_json(movement, reduced) },
      latest: summary[:latest],
      shortages: summary[:shortages],
      contribution: summary[:contribution]
    }
  end

  def history
    render json: { entries: MovementHistory.list(company: current_user.company, user: current_user, params: params) }
  end

  def context
    item = current_user.company.items.active.find_by(id: params[:item_id])
    location = current_user.company.storage_locations.active.find_by(id: params[:storage_location_id])
    unless item && location
      return render_errors(["在庫の対象が見つかりません"], status: :not_found)
    end

    recent = current_user.company.movements
                          .where(item_id: item.id, storage_location_id: location.id)
                          .includes(:item)
                          .order(occurred_on: :desc, id: :desc)
                          .limit(3)
                          .to_a
                          .reverse
    balances = MovementBalance.after_all(current_user.company, recent)
    balance_on = balance_on(item, location)
    return if performed?

    render json: {
      recent: recent.map { |movement| recent_json(movement, balances) },
      current_quantity: DecimalText.format(StockBalance.for(current_user.company, item.id, location.id)),
      balance_on: balance_on,
      return_quote: return_quote(item, location)
    }
  end

  def show
    movement = current_user.company.movements.includes(:item, :storage_location, :department, :purpose, :staff_member, :recorded_by).find_by(id: params[:id])
    if movement.nil?
      return render_errors(["記録が見つかりません"], status: :not_found)
    end

    render json: {
      movement: movement_json(movement),
      entry: MovementHistory.entry_for(company: current_user.company, user: current_user, movement: movement)
    }
  end

  def create
    result = if %w[trouble stock_reduction].include?(params[:kind].to_s)
      TroubleEntry.create(company: current_user.company, user: current_user, params: params)
    else
      MovementEntry.create(company: current_user.company, user: current_user, params: params)
    end
    if result.errors.any?
      render_errors(result.errors)
    else
      render json: {
        movements: result.movements.map { |movement| movement_json(movement) },
        warnings: result.warnings
      }, status: :created
    end
  end

  def destroy
    movement = current_user.company.movements.find_by(id: params[:id])
    if movement.nil?
      return render_errors(["記録が見つかりません"], status: :not_found)
    end
    unless movement.recorded_by_id == current_user.id || current_user.membership&.role == "admin"
      return render_errors(["この記録は削除できません"], status: :forbidden)
    end

    notices = []
    company = current_user.company
    company.with_lock do
      movement = company.movements.lock.find_by(id: movement.id)
      if movement.nil?
        render_errors(["記録が見つかりません"], status: :not_found)
        next
      end
      if movement.kind == "trouble" && movement.stock_reductions.exists?
        render_errors(["在庫を減らした記録があるため、先にその記録を削除してください"])
        next
      end
      pair = alert_pair(movement)
      company.movement_deletions.create!(
        deleted_by: current_user,
        kind: movement.kind,
        item_name: movement.item.name,
        quantity: movement.quantity,
        deleted_at: Time.current
      )
      movement.destroy!
      notices = ReorderAlert.crossed([pair].compact)
    end
    return if performed?

    ReorderAlert.deliver(company, notices)
    head :no_content
  end

  private

  def alert_pair(movement)
    return if movement.storage_location_id.nil?
    return unless Movement::STOCK_KINDS.include?(movement.kind) || movement.kind == "stock_reduction"

    {
      item: movement.item,
      location: movement.storage_location,
      before_quantity: StockBalance.for(movement.company, movement.item_id, movement.storage_location_id),
      before_point: movement.item.reorder_point
    }
  end

  def require_inbound_editor
    return unless params[:kind].to_s == "inbound"

    require_master_editor
  end

  def require_stocktake_editor
    return unless params[:kind].to_s == "stocktake"

    require_master_editor
  end

  def require_stock_reducer
    return unless params[:kind].to_s == "stock_reduction"

    require_master_editor
  end

  def balance_on(item, location)
    raw = params[:occurred_on].to_s.strip
    return nil if raw.blank?

    date = Date.iso8601(raw)
    unless date.iso8601 == raw
      render_errors(["日付を入力してください"])
      return nil
    end

    DecimalText.format(StockBalance.through(current_user.company, item.id, location.id, date))
  rescue ArgumentError, Date::Error
    render_errors(["日付を入力してください"])
    nil
  end

  def return_quote(item, location)
    department_id = params[:department_id].presence
    return nil if department_id.blank?

    scope = current_user.company.movements.where(department_id: department_id, item_id: item.id, storage_location_id: location.id)
    latest = scope.where(kind: "outbound").order(occurred_on: :desc, id: :desc).first
    available = scope.where(kind: "outbound").sum(:quantity) - scope.where(kind: "warehouse_return").sum(:quantity)
    {
      unit_price: latest&.unit_price,
      returnable: DecimalText.format(available)
    }
  end

  def recent_json(movement, balances)
    {
      occurred_on: movement.occurred_on.iso8601,
      kind: movement.kind,
      quantity: DecimalText.format(movement.quantity),
      unit: movement.item.unit,
      balance: DecimalText.format(balances.fetch(movement.id))
    }
  end

  def movement_json(movement, reduced = nil)
    reducible = movement.reducible_reason?
    reduced_amount = if reducible
      reduced ? reduced.fetch(movement.id, 0) : movement.stock_reductions.sum(:quantity)
    end
    {
      id: movement.id,
      kind: movement.kind,
      occurred_on: movement.occurred_on.iso8601,
      item_id: movement.item_id,
      item_name: movement.item.name,
      unit: movement.item.unit,
      storage_location_id: movement.storage_location_id,
      storage_location_name: movement.storage_location&.name,
      department_id: movement.department_id,
      department_name: movement.department&.name,
      purpose_id: movement.purpose_id,
      purpose_name: movement.purpose&.name,
      staff_member_id: movement.staff_member_id,
      staff_member_name: movement.staff_member&.name,
      quantity: DecimalText.format(movement.quantity),
      unit_price: movement.unit_price,
      tax_category: movement.tax_category,
      tax_rate: movement.tax_rate,
      tax_excluded_amount: movement.tax_excluded_amount,
      tax_amount: movement.tax_amount,
      tax_included_amount: movement.tax_included_amount,
      supplier_name: movement.supplier_name,
      trouble_reason: movement.trouble_reason,
      note: movement.note,
      source_movement_id: movement.source_movement_id,
      reduced_quantity: reduced_amount.nil? ? nil : DecimalText.format(reduced_amount),
      remaining_quantity: reduced_amount.nil? ? nil : DecimalText.format([movement.quantity - reduced_amount, 0].max),
      can_reduce: reducible && %w[admin editor].include?(current_user.membership&.role),
      can_delete: movement.recorded_by_id == current_user.id || current_user.membership&.role == "admin"
    }
  end
end
