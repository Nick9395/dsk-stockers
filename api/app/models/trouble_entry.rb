# トラブル記録と、そこから在庫を減らす記録。トラブル記録だけでは在庫を変えない。
class TroubleEntry
  Result = Struct.new(:movements, :warnings, :errors, keyword_init: true)

  def self.create(company:, user:, params:)
    new(company, user, params).create
  end

  def initialize(company, user, params)
    @company = company
    @user = user
    @params = params
    @errors = []
  end

  def create
    kind = @params[:kind].to_s
    @errors << "記録の種類が正しくありません" unless %w[trouble stock_reduction].include?(kind)
    @occurred_on = parse_date(@params[:occurred_on])
    return failure if @errors.any?

    kind == "trouble" ? create_trouble : create_reduction
  end

  private

  def failure
    Result.new(movements: [], warnings: [], errors: @errors)
  end

  def create_trouble
    lines = Array(@params[:lines])
    @errors << "行を入力してください" if lines.empty?
    @errors << "トラブル記録は1件につき1つの物品です" if lines.length > 1
    reason = @params[:trouble_reason].to_s.strip
    @errors << "内容を選択してください" unless Movement::TROUBLE_REASONS.include?(reason)
    supplier_name = TextNormalizer.strip_text(@params[:supplier_name])
    note = read_note
    @errors << "仕入先は100文字以内で入力してください" if supplier_name.present? && supplier_name.length > 100
    return failure if @errors.any?

    line = build_trouble_line(lines.first)
    staff = find_staff
    validate_staff_department(staff, line[:department])
    return failure if @errors.any?

    movements = []
    @company.with_lock do
      apply_master_price(line)
      if @errors.any?
        raise ActiveRecord::Rollback
      end

      movements << save_movement(line, kind: "trouble", reason: reason, staff: staff, supplier_name: supplier_name, note: note, source: nil)
    end
    return failure if @errors.any?

    Result.new(movements: movements, warnings: [], errors: [])
  end

  def create_reduction
    lines = Array(@params[:lines])
    @errors << "行を入力してください" if lines.empty?
    @errors << "在庫を減らす記録は1件につき1つの物品です" if lines.length > 1
    note = read_note
    return failure if @errors.any?

    movements = []
    before_pairs = []
    @company.with_lock do
      source = @company.movements.lock.find_by(id: @params[:source_movement_id], kind: "trouble")
      if source.nil?
        @errors << "トラブル記録が見つかりません"
        raise ActiveRecord::Rollback
      end
      unless Movement::REDUCTION_REASONS.include?(source.trouble_reason)
        @errors << "個数不足と故障からは在庫を減らせません"
        raise ActiveRecord::Rollback
      end

      line = build_reduction_line(lines.first, source)
      raise ActiveRecord::Rollback if @errors.any?

      apply_master_price(line)
      raise ActiveRecord::Rollback if @errors.any?

      reduced = @company.movements.where(kind: "stock_reduction", source_movement_id: source.id).sum(:quantity)
      remaining = source.quantity - reduced
      stock = StockBalance.for(@company, line[:item].id, line[:location].id)
      if line[:quantity] > stock
        @errors << "#{line[:item].name}（#{line[:location].name}）の在庫は#{DecimalText.format(stock)}です。それを超えて減らせません。"
      elsif line[:quantity] > remaining
        @errors << "数量はトラブル記録の範囲にしてください"
      end
      raise ActiveRecord::Rollback if @errors.any?

      before_pairs = [{
        item: line[:item],
        location: line[:location],
        before_quantity: stock,
        before_point: line[:item].reorder_point
      }]
      movements << save_movement(line, kind: "stock_reduction", reason: source.trouble_reason, staff: nil, supplier_name: nil, note: note, source: source)
    end
    return failure if @errors.any?

    ReorderAlert.deliver(@company, ReorderAlert.crossed(before_pairs))
    Result.new(movements: movements, warnings: [], errors: [])
  end

  def save_movement(line, kind:, reason:, staff:, supplier_name:, note:, source:)
    amounts = tax_amounts(line)
    @company.movements.create!(
      batch_id: SecureRandom.uuid,
      kind: kind,
      occurred_on: @occurred_on,
      item: line[:item],
      storage_location: line[:location],
      department: line[:department],
      purpose: nil,
      staff_member: staff,
      recorded_by: @user,
      quantity: line[:quantity],
      unit_price: line[:unit_price],
      tax_category: line[:tax_name],
      tax_rate: line[:tax_rate],
      tax_excluded_amount: amounts[:tax_excluded_amount],
      tax_amount: amounts[:tax_amount],
      tax_included_amount: amounts[:tax_included_amount],
      supplier_name: supplier_name,
      trouble_reason: reason,
      note: note,
      source_movement: source
    )
  end

  def build_trouble_line(raw)
    raw = raw || {}
    reject_purpose(raw)
    item = @company.items.active.find_by(id: raw[:item_id])
    @errors << "品名を選択してください" if item.nil?
    location = find_location(raw[:storage_location_id])
    {
      item: item,
      location: location,
      quantity: parse_quantity(raw[:quantity]),
      department: find_department(raw[:department_id]),
      unit_price: nil,
      tax_name: nil,
      tax_rate: nil
    }
  end

  def build_reduction_line(raw, source)
    raw = raw || {}
    reject_purpose(raw)
    if raw[:item_id].blank?
      @errors << "品名を選択してください"
    elsif raw[:item_id].to_i != source.item_id
      @errors << "物品はトラブル記録と同じものにしてください"
    end
    location = @company.storage_locations.active.find_by(id: raw[:storage_location_id])
    @errors << "保管場所を選択してください" if location.nil?
    {
      item: source.item,
      location: location,
      quantity: parse_quantity(raw[:quantity]),
      department: nil,
      unit_price: nil,
      tax_name: nil,
      tax_rate: nil
    }
  end

  def reject_purpose(raw)
    @errors << "用途は出庫だけに記録します" if raw[:purpose_id].present?
  end

  def find_location(raw)
    return nil if raw.blank?

    location = @company.storage_locations.active.find_by(id: raw)
    @errors << "保管場所を選択してください" if location.nil?
    location
  end

  def find_department(raw)
    return nil if raw.blank?

    department = @company.departments.active.find_by(id: raw)
    if department.nil?
      @errors << "部署が見つかりません"
      return nil
    end
    return department if admin?

    allowed = @user.membership.department_ids
    if allowed.exclude?(department.id)
      @errors << "部署は選べません"
      return nil
    end
    department
  end

  def find_staff
    raw = @params[:staff_member_id]
    return nil if raw.blank?

    staff = @company.staff_members.active.find_by(id: raw)
    @errors << "職員が見つかりません" if staff.nil?
    staff
  end

  def validate_staff_department(staff, department)
    return if staff.nil? || department.nil?
    return if staff.department_ids.include?(department.id)

    @errors << "選択した職員は、この部署に所属していません"
  end

  def read_note
    note = TextNormalizer.strip_text(@params[:note])
    @errors << "備考は#{Item::NOTE_MAX}文字以内で入力してください" if note.present? && note.length > Item::NOTE_MAX
    note
  end

  def admin?
    @user.membership&.role == "admin"
  end

  # 入力欄は置かない。物品の税抜単価から、記録日の税込単価を写す。費用には加えない。
  def apply_master_price(line)
    return if line[:item].nil? || line[:quantity].nil? || @occurred_on.nil?

    tax_name = line[:item].tax_rate_name
    rate = tax_name&.percent_on(@occurred_on)
    if rate.nil?
      @errors << "この日付の税率が設定されていません"
      return
    end
    line[:tax_name] = tax_name.name
    line[:tax_rate] = rate
    line[:unit_price] = TaxAmount.included_unit_price(line[:item].unit_price || 0, rate)
  end

  def tax_amounts(line)
    included = TaxAmount.included_amount(line[:unit_price], line[:quantity])
    TaxAmount.split(tax_included: included, rate: line[:tax_rate])
  end

  def parse_date(raw)
    text = raw.to_s.strip
    date = Date.iso8601(text) if text.match?(/\A\d{4}-\d{2}-\d{2}\z/)
    if date.nil?
      @errors << "日付を入力してください"
    elsif date > Date.current
      @errors << "未来の日付は記録できません"
    end
    date
  rescue Date::Error
    @errors << "日付を入力してください"
    nil
  end

  def parse_quantity(raw)
    text = raw.to_s.strip
    value = BigDecimal(text) if text.match?(/\A\d+(\.\d{1,3})?\z/)
    if value.nil? || value <= 0 || value > BigDecimal("9999999.999")
      @errors << "数量は0より大きく、小数第3位までの数で入力してください"
      return nil
    end
    value
  end
end
