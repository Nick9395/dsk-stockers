class MovementHistory
  LIST_LIMIT = 50

  def self.list(company:, user:, params:)
    new(company, user, params).list
  end

  def initialize(company, user, params)
    @company = company
    @user = user
    @params = params
  end

  def list
    sort = @params[:sort].to_s
    sort = "occurred_on" unless %w[occurred_on quantity amount balance].include?(sort)
    direction = @params[:direction].to_s == "asc" ? :asc : :desc
    movements = movement_scope.to_a
    deletions = deletion_scope.to_a
    entries = movements.map { |movement| movement_entry(movement) } + deletions.map { |deletion| deletion_entry(deletion) }
    entries = sort_entries(entries, sort, direction)
    entries.first(LIST_LIMIT)
  end

  private

  def movement_scope
    kind = @params[:kind].to_s
    scope = @company.movements.includes(:item, :storage_location, :department, :purpose, :staff_member, :recorded_by)
    scope = scope.none if kind == "deletion"
    scope = scope.where(kind: kind) if Movement::KINDS.include?(kind)
    scope = scope.where(department_id: @params[:department_id]) if @params[:department_id].present?
    scope = scope.where(storage_location_id: @params[:storage_location_id]) if @params[:storage_location_id].present?
    scope.order(occurred_on: :desc, id: :desc).limit(200)
  end

  def deletion_scope
    return MovementDeletion.none unless show_deletions?

    @company.movement_deletions.includes(:deleted_by).order(deleted_at: :desc, id: :desc).limit(200)
  end

  def show_deletions?
    return false unless %w[admin editor].include?(@user.membership&.role)
    return false if @params[:department_id].present? || @params[:storage_location_id].present?

    kind = @params[:kind].to_s
    kind.blank? || kind == "deletion"
  end

  def movement_entry(movement)
    {
      entry_type: "movement",
      id: movement.id,
      kind: movement.kind,
      occurred_on: movement.occurred_on.iso8601,
      item_name: movement.item.name,
      unit: movement.item.unit,
      quantity: DecimalText.format(movement.quantity),
      storage_location_name: movement.storage_location.name,
      department_name: movement.department&.name,
      purpose_name: movement.purpose&.name,
      staff_member_name: movement.staff_member&.name,
      unit_price: movement.unit_price,
      tax_included_amount: movement.tax_included_amount,
      balance: DecimalText.format(MovementBalance.after(movement)),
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
      unit_price: nil,
      tax_included_amount: nil,
      balance: nil,
      can_delete: false,
      deleted_by_name: actor.display_name.presence || actor.login_id || actor.email,
      deleted_kind: deletion.kind,
      sort_on: deletion.deleted_at.to_date,
      sort_id: deletion.id
    }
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
