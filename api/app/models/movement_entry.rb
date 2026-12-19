# 入庫、出庫、倉庫へもどすを、複数行まとめて1回で記録する。
class MovementEntry
  Result = Struct.new(:movements, :warnings, :errors, keyword_init: true)
  FIXED_DEPARTMENT_ERROR = "所属部署が1つでないため、出庫と倉庫へもどすは記録できません。契約者がユーザー管理で所属部署を1つ設定します。"

  def self.create(company:, user:, params:)
    new(company, user, params).create
  end

  def initialize(company, user, params)
    @company = company
    @user = user
    @params = params
    @errors = []
    @fixed_department = nil
  end

  def create
    kind = @params[:kind].to_s
    @errors << "記録の種類が正しくありません" unless Movement::STOCK_KINDS.include?(kind)
    @occurred_on = parse_date(@params[:occurred_on])
    lines = Array(@params[:lines])
    @errors << "行を入力してください" if lines.empty?
    @errors << "棚卸しは1件につき1つの物品です" if kind == "stocktake" && lines.length > 1
    return failure if @errors.any?

    supplier_name = TextNormalizer.strip_text(@params[:supplier_name])
    validate_header(kind, supplier_name)
    prepare_fixed_department(kind)
    staff = find_staff
    built = lines.map { |line| build_line(line, kind) }
    return failure if @errors.any?

    validate_staff_departments(kind, staff, built)
    return failure if @errors.any?

    movements = []
    warnings = []
    before_pairs = []
    @company.with_lock do
      apply_stocktake_deltas(built) if kind == "stocktake"
      if kind == "warehouse_return"
        apply_return_limits(built)
      else
        apply_included_prices(built)
      end
      if @errors.any?
        raise ActiveRecord::Rollback
      end

      before_pairs = ReorderAlert.capture(@company, built.map { |line| [line[:item], line[:location]] })
      warnings = stock_warnings(kind, built)
      batch_id = SecureRandom.uuid
      built.each do |line|
        amounts = tax_amounts(line)
        movements << @company.movements.create!(
          batch_id: batch_id,
          kind: kind,
          occurred_on: @occurred_on,
          item: line[:item],
          storage_location: line[:location],
          department: line[:department],
          purpose: line[:purpose],
          staff_member: staff,
          recorded_by: @user,
          quantity: line[:quantity],
          unit_price: line[:unit_price],
          tax_category: line[:tax_name],
          tax_rate: line[:tax_rate],
          tax_excluded_amount: amounts[:tax_excluded_amount],
          tax_amount: amounts[:tax_amount],
          tax_included_amount: amounts[:tax_included_amount],
          supplier_name: kind == "inbound" ? supplier_name : nil,
          trouble_reason: nil
        )
      end
    end
    return failure if @errors.any?

    ReorderAlert.deliver(@company, ReorderAlert.crossed(before_pairs))
    Result.new(movements: movements, warnings: warnings, errors: [])
  end

  private

  def failure
    Result.new(movements: [], warnings: [], errors: @errors)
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

  def validate_header(kind, supplier_name)
    if supplier_name.present? && supplier_name.length > 100
      @errors << "仕入先は100文字以内で入力してください"
    end
    if @params[:trouble_reason].present?
      @errors << "納品トラブルはトラブル記録に書いてください"
    end
    return if kind == "inbound"

    @errors << "仕入先は入庫とトラブル記録だけに記録します" if supplier_name.present?
  end

  def prepare_fixed_department(kind)
    return if kind == "inbound" || kind == "stocktake" || admin?

    ids = @user.membership.department_ids
    @fixed_department = @company.departments.active.find_by(id: ids.first) if ids.length == 1
    return if @fixed_department

    @errors << FIXED_DEPARTMENT_ERROR
  end

  def admin?
    @user.membership&.role == "admin"
  end

  def find_staff
    raw = @params[:staff_member_id]
    return nil if raw.blank?

    staff = @company.staff_members.active.find_by(id: raw)
    @errors << "職員が見つかりません" if staff.nil?
    staff
  end

  def build_line(line, kind)
    item = @company.items.active.find_by(id: line[:item_id])
    location = @company.storage_locations.active.find_by(id: line[:storage_location_id])
    @errors << "品名を選択してください" if item.nil?
    @errors << "保管場所を選択してください" if location.nil?
    quantity = kind == "stocktake" ? parse_actual(line[:quantity]) : parse_quantity(line[:quantity])
    excluded_price = if item.nil? || kind == "warehouse_return"
      nil
    elsif kind == "stocktake"
      item.unit_price || 0
    else
      parse_price(line[:unit_price], item)
    end
    department = find_department(line[:department_id], kind)
    purpose = find_purpose(line[:purpose_id], kind)
    {
      item: item,
      location: location,
      quantity: quantity,
      excluded_price: excluded_price,
      unit_price: nil,
      department: department,
      purpose: purpose,
      tax_name: nil,
      tax_rate: nil
    }
  end

  def parse_actual(raw)
    text = raw.to_s.strip
    value = BigDecimal(text) if text.match?(/\A\d+(\.\d{1,3})?\z/)
    if value.nil? || value > BigDecimal("9999999.999")
      @errors << "実数は0以上、小数第3位までの数で入力してください"
      return nil
    end
    value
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

  def parse_price(raw, item)
    text = raw.nil? ? "" : raw.to_s.strip
    return item.unit_price || 0 if text.empty?
    return text.to_i if text.match?(/\A\d+\z/) && text.to_i <= Item::PRICE_MAX

    @errors << "税抜単価は0以上#{Item::PRICE_MAX}以下の整数で入力してください"
    nil
  end

  def find_department(raw, kind)
    if kind == "inbound" || kind == "stocktake"
      @errors << "部署は出庫だけに記録します" if raw.present?
      return nil
    end
    unless admin?
      return @fixed_department if @fixed_department

      return nil
    end

    if raw.blank?
      @errors << "部署を選択してください"
      return nil
    end

    department = @company.departments.active.find_by(id: raw)
    if department.nil?
      @errors << "部署が見つかりません"
      return nil
    end
    allowed = @user.membership.department_ids
    if allowed.any? && allowed.exclude?(department.id)
      @errors << "部署は選べません"
      return nil
    end
    department
  end

  def find_purpose(raw, kind)
    return nil if raw.blank?

    if kind != "outbound"
      @errors << "用途は出庫だけに記録します"
      return nil
    end

    purpose = @company.purposes.active.find_by(id: raw)
    @errors << "用途が見つかりません" if purpose.nil?
    purpose
  end

  def validate_staff_departments(kind, staff, built)
    return if staff.nil? || %w[outbound warehouse_return].exclude?(kind)

    department_ids = built.filter_map { |line| line[:department]&.id }.uniq
    return if department_ids.empty?

    assigned = staff.department_ids
    return if department_ids.all? { |id| assigned.include?(id) }

    @errors << "選択した職員は、この部署に所属していません"
  end

  def apply_return_limits(built)
    groups = Hash.new { |hash, key| hash[key] = [] }
    built.each do |line|
      next if line[:item].nil? || line[:location].nil? || line[:department].nil? || line[:quantity].nil?

      groups[[line[:department].id, line[:item].id, line[:location].id]] << line
    end
    groups.each do |(department_id, item_id, location_id), lines|
      scope = @company.movements.where(department_id: department_id, item_id: item_id, storage_location_id: location_id)
      latest = scope.where(kind: "outbound").order(occurred_on: :desc, id: :desc).first
      available = scope.where(kind: "outbound").sum(:quantity) - scope.where(kind: "warehouse_return").sum(:quantity)
      requested = lines.sum { |line| line[:quantity] }
      item = lines.first[:item]
      location = lines.first[:location]
      if latest.nil? || requested > available
        @errors << "#{item.name}（#{location.name}）を倉庫へもどせる数量は#{DecimalText.format(available)}です。"
        next
      end
      lines.each do |line|
        line[:unit_price] = latest.unit_price
        line[:tax_name] = latest.tax_category
        line[:tax_rate] = latest.tax_rate
      end
    end
  end

  # 入力された実数を、その日付の残りとの差に置き換える。差がなければ記録しない。
  def apply_stocktake_deltas(built)
    line = built.first
    return if line.nil? || line[:item].nil? || line[:location].nil? || line[:quantity].nil? || @occurred_on.nil?

    balance = StockBalance.through(@company, line[:item].id, line[:location].id, @occurred_on)
    delta = line[:quantity] - balance
    if delta.zero?
      @errors << "#{line[:item].name}（#{line[:location].name}）の実数は、この日付の残りと同じです。"
      return
    end
    line[:quantity] = delta
  end

  def stock_warnings(kind, built)
    return stocktake_warning(built) if kind == "stocktake"
    return [] unless kind == "outbound"

    deltas = Hash.new(0)
    built.each do |line|
      next if line[:item].nil? || line[:location].nil? || line[:quantity].nil?

      deltas[[line[:item].id, line[:location].id]] -= line[:quantity]
    end
    deltas.filter_map do |(item_id, location_id), delta|
      current = StockBalance.for(@company, item_id, location_id)
      remaining = current + delta
      next if remaining >= 0

      item = built.find { |line| line[:item]&.id == item_id }[:item]
      location = built.find { |line| line[:location]&.id == location_id }[:location]
      "#{item.name}（#{location.name}）の在庫が不足します。この記録の後の在庫は#{DecimalText.format(remaining)}です。"
    end
  end

  def stocktake_warning(built)
    line = built.first
    return [] if line.nil? || line[:item].nil? || line[:location].nil? || line[:quantity].nil?

    current = StockBalance.for(@company, line[:item].id, line[:location].id)
    remaining = current + line[:quantity]
    return [] if remaining >= 0

    ["#{line[:item].name}（#{line[:location].name}）の在庫が不足します。この記録の後の在庫は#{DecimalText.format(remaining)}です。"]
  end

  # 入力された税抜単価を、記録日の税率で税込単価にする。会社のロックの中で行う。
  def apply_included_prices(built)
    built.each do |line|
      next if line[:item].nil? || line[:excluded_price].nil? || @occurred_on.nil?

      tax_name = line[:item].tax_rate_name
      rate = tax_name&.percent_on(@occurred_on)
      if rate.nil?
        @errors << "この日付の税率が設定されていません"
        break
      end
      line[:tax_name] = tax_name.name
      line[:tax_rate] = rate
      line[:unit_price] = TaxAmount.included_unit_price(line[:excluded_price], rate)
    end
  end

  def tax_amounts(line)
    included = TaxAmount.included_amount(line[:unit_price], line[:quantity].abs)
    TaxAmount.split(tax_included: included, rate: line[:tax_rate])
  end
end
