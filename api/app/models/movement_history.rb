class MovementHistory
  LIST_LIMIT = 50
  CANDIDATE_LIMIT = 200

  def self.list(company:, user:, params:)
    new(company, user, params).list
  end

  def self.entry_for(company:, user:, movement:)
    new(company, user, {}).detail(movement)
  end

  def initialize(company, user, params)
    @company = company
    @user = user
    @params = params
  end

  def detail(movement)
    reduced = movement.reducible_reason? ? Movement.reduced_quantities(@company, [movement.id]) : {}
    counted = movement.kind == "trouble" || movement.storage_location_id.nil? ? [] : [movement]
    balances = MovementBalance.after_all(@company, counted)
    movement_entry(movement, reduced, balances).except(:sort_on, :sort_id)
  end

  def list
    sort = @params[:sort].to_s
    sort = "occurred_on" unless %w[occurred_on quantity amount balance].include?(sort)
    direction = @params[:direction].to_s == "asc" ? :asc : :desc
    movements = movement_scope.to_a
    deletions = deletion_scope.to_a
    reduced = Movement.reduced_quantities(@company, movements.select(&:reducible_reason?).map(&:id))
    balances = MovementBalance.after_all(@company, movements.reject { |movement| movement.kind == "trouble" || movement.storage_location_id.nil? })
    entries = movements.map { |movement| movement_entry(movement, reduced, balances) } + deletions.map { |deletion| deletion_entry(deletion) }
    entries = sort_entries(entries, sort, direction)
    on_date.nil? ? entries.first(LIST_LIMIT) : entries
  end

  private

  # 空欄は日付で絞らない。画面の日付欄は YYYY-MM-DD を送る。壊れた値はその日の記録なしとして扱う。
  def on_date
    return @on_date if defined?(@on_date)

    raw = @params[:occurred_on].to_s.strip
    @on_date = if raw.blank?
      nil
    else
      parsed = Date.iso8601(raw)
      parsed.iso8601 == raw ? parsed : :invalid
    end
  rescue ArgumentError, Date::Error
    @on_date = :invalid
  end

  def movement_scope
    kind = @params[:kind].to_s
    scope = @company.movements.includes(:item, :storage_location, :department, :purpose, :staff_member, :recorded_by)
    scope = scope.none if kind == "deletion" || on_date == :invalid
    scope = scope.where(kind: kind) if Movement::KINDS.include?(kind)
    scope = scope.where(department_id: @params[:department_id]) if @params[:department_id].present?
    scope = scope.where(storage_location_id: @params[:storage_location_id]) if @params[:storage_location_id].present?
    scope = scope.where(occurred_on: on_date) if on_date.is_a?(Date)
    scope = scope.order(occurred_on: :desc, id: :desc)
    on_date.nil? ? scope.limit(CANDIDATE_LIMIT) : scope
  end

  def deletion_scope
    return MovementDeletion.none unless show_deletions?
    return MovementDeletion.none if on_date == :invalid

    scope = @company.movement_deletions.includes(:deleted_by).order(deleted_at: :desc, id: :desc)
    return scope.limit(CANDIDATE_LIMIT) unless on_date.is_a?(Date)

    # 履歴に出ている削除日は、アプリのタイムゾーンでの日付。
    start = on_date.in_time_zone.beginning_of_day
    scope.where(deleted_at: start...start.next_day)
  end

  def show_deletions?
    return false unless %w[admin editor].include?(@user.membership&.role)
    return false if @params[:department_id].present? || @params[:storage_location_id].present?

    kind = @params[:kind].to_s
    kind.blank? || kind == "deletion"
  end

  def movement_entry(movement, reduced, balances)
    reducible = movement.reducible_reason?
    expense = %w[trouble stock_reduction].exclude?(movement.kind)
    balance = if movement.kind == "trouble" || movement.storage_location_id.nil?
      nil
    else
      DecimalText.format(balances.fetch(movement.id))
    end
    {
      entry_type: "movement",
      id: movement.id,
      kind: movement.kind,
      occurred_on: movement.occurred_on.iso8601,
      item_name: movement.item.name,
      unit: movement.item.unit,
      quantity: DecimalText.format(movement.quantity),
      storage_location_name: movement.storage_location&.name,
      department_name: movement.department&.name,
      purpose_name: movement.purpose&.name,
      staff_member_name: movement.staff_member&.name,
      trouble_reason: movement.trouble_reason,
      reduced_quantity: reducible ? DecimalText.format(reduced.fetch(movement.id, 0)) : nil,
      can_reduce: reducible && %w[admin editor].include?(@user.membership&.role),
      unit_price: expense ? movement.unit_price : nil,
      tax_category: expense ? movement.tax_category : nil,
      tax_rate: expense ? movement.tax_rate : nil,
      tax_excluded_amount: expense ? movement.tax_excluded_amount : nil,
      tax_amount: expense ? movement.tax_amount : nil,
      tax_included_amount: expense ? movement.tax_included_amount : nil,
      supplier_name: movement.supplier_name,
      note: movement.note,
      recorded_by_name: person_name(movement.recorded_by),
      balance: balance,
      can_delete: movement.recorded_by_id == @user.id || @user.membership&.role == "admin",
      deleted_by_name: nil,
      sort_on: movement.occurred_on,
      sort_id: movement.id
    }
  end

  def deletion_entry(deletion)
    actor = deletion.deleted_by
    {
      entry_type: "deletion",
      id: deletion.id,
      kind: "deletion",
      occurred_on: deletion.deleted_at.in_time_zone.strftime("%Y-%m-%d"),
      item_name: deletion.item_name,
      unit: "",
      quantity: DecimalText.format(deletion.quantity),
      storage_location_name: nil,
      department_name: nil,
      purpose_name: nil,
      staff_member_name: nil,
      trouble_reason: nil,
      reduced_quantity: nil,
      can_reduce: false,
      unit_price: nil,
      tax_category: nil,
      tax_rate: nil,
      tax_excluded_amount: nil,
      tax_amount: nil,
      tax_included_amount: nil,
      supplier_name: nil,
      note: nil,
      recorded_by_name: nil,
      balance: nil,
      can_delete: false,
      deleted_by_name: person_name(actor),
      deleted_kind: deletion.kind,
      sort_on: deletion.deleted_at.to_date,
      sort_id: deletion.id
    }
  end

  def person_name(user)
    return nil if user.nil?

    user.display_name.presence || user.login_id || user.email
  end

  def sort_entries(entries, sort, direction)
    sorted = case sort
    when "quantity"
      entries.sort_by { |entry| [entry[:quantity].to_d, entry[:sort_id]] }
    when "amount"
      entries.sort_by { |entry| [entry[:tax_included_amount] || -1, entry[:sort_id]] }
    when "balance"
      entries.sort_by { |entry| [entry[:balance].nil? ? 1 : 0, entry[:balance].nil? ? 0 : entry[:balance].to_d, entry[:sort_id]] }
    else
      entries.sort_by { |entry| [entry[:sort_on], entry[:sort_id]] }
    end
    sorted.reverse! if direction == :desc
    sorted.map { |entry| entry.except(:sort_on, :sort_id) }
  end
end
