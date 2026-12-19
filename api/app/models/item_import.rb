# 物品のExcel/CSVを全行確認し、問題がなければ一度に登録する。在庫は作らず、発注点の通知も出さない。
class ItemImport
  Result = Struct.new(:imported_count, :errors, keyword_init: true)
  NAME_HEADERS = { "品名" => 2, "商品名" => 1 }.freeze
  COLUMNS = {
    "管理種別" => :kind,
    "単位" => :unit,
    "税区分" => :tax,
    "税抜単価" => :unit_price,
    "発注点" => :reorder_point,
    "カテゴリー" => :category,
    "管理番号" => :management_number,
    "バーコード" => :barcode,
    "備考" => :note
  }.freeze
  KINDS = { "消耗品" => "consumable", "貸出品" => "loan" }.freeze
  SCIENTIFIC = /\A[+-]?\d+(?:\.\d+)?[eE][+-]?\d+\z/
  Row = Struct.new(:number, :attributes, :errors, keyword_init: true)

  def self.call(company, file)
    new(company, file).call
  end

  def initialize(company, file)
    @company = company
    @file = file
  end

  def call
    parsed = ItemSpreadsheet.read(@file)
    return failure([parsed.error]) if parsed.error

    indexes, missing = map_headers(parsed.rows.first || [])
    return failure(missing) if missing.any?

    rows, need_standard = build_rows(parsed.rows, indexes)
    return failure(["取り込む物品がありません"]) if rows.empty?

    save(rows, need_standard)
  end

  private

  def map_headers(header_row)
    indexes = {}
    name_rank = 0
    header_row.each_with_index do |header, index|
      label = TextNormalizer.strip_text(header).to_s
      rank = NAME_HEADERS[label]
      if rank && rank > name_rank
        indexes[:name] = index
        name_rank = rank
        next
      end

      key = COLUMNS[label]
      indexes[key] ||= index if key
    end
    missing = []
    missing << "品名の列がありません" unless indexes[:name]
    missing << "単位の列がありません" unless indexes[:unit]
    [indexes, missing]
  end

  def build_rows(table, indexes)
    tax_names = @company.tax_rate_names.pluck(:name, :id).to_h
    need_standard = false
    rows = []
    table.drop(1).each_with_index do |cells, offset|
      name = field(cells, indexes[:name])
      next if name.blank?

      errors = []
      kind, kind_error = kind_of(field(cells, indexes[:kind]))
      errors << kind_error if kind_error
      tax_id, tax_error = tax_of(field(cells, indexes[:tax]), tax_names)
      need_standard = true if tax_error == :missing_standard
      errors << "この税区分は登録されていません" if tax_error == :unknown
      rows << Row.new(
        number: offset + 2,
        errors: errors,
        attributes: {
          name: name,
          kind: kind,
          unit: field(cells, indexes[:unit]),
          tax_rate_name_id: tax_id,
          unit_price: clean_price(field(cells, indexes[:unit_price])),
          reorder_point: clean_point(field(cells, indexes[:reorder_point])),
          category: field(cells, indexes[:category]),
          management_number: identifier(field(cells, indexes[:management_number]), "管理番号", errors),
          barcode: identifier(field(cells, indexes[:barcode]), "バーコード", errors),
          note: field(cells, indexes[:note])
        }
      )
    end
    [rows, need_standard]
  end

  def kind_of(text)
    return ["consumable", nil] if text.blank?

    kind = KINDS[text]
    return [kind, nil] if kind

    ["consumable", "管理種別は消耗品か貸出品で入力してください"]
  end

  def tax_of(text, tax_names)
    if text.blank?
      id = tax_names["標準"]
      return [id, id ? nil : :missing_standard]
    end

    id = tax_names[text]
    [id, id ? nil : :unknown]
  end

  def identifier(text, label, errors)
    return text unless text.match?(SCIENTIFIC)

    errors << "#{label}が数値に変換されています"
    ""
  end

  def field(cells, index)
    return "" if index.nil?

    TextNormalizer.strip_text(cells[index]).to_s
  end

  def clean_price(text)
    digits(text).gsub(/[,\s，]/, "").sub(/\A[¥￥]/, "").sub(/円\z/, "").sub(/\.0+\z/, "")
  end

  def clean_point(text)
    digits(text).gsub(/[,\s，]/, "").sub(/\.0+\z/, "")
  end

  def digits(text)
    text.to_s.tr("０-９．", "0-9.")
  end

  def save(rows, need_standard)
    messages = []
    saved = false
    @company.with_lock do
      messages << "税区分の「標準」が登録されていません" if need_standard
      messages << "物品は#{Item.limit}件までです" if @company.items.active.count + rows.size > Item.limit
      messages.concat(duplicate_messages(rows))
      messages.concat(row_messages(rows))
      messages.uniq!
      raise ActiveRecord::Rollback if messages.any?

      rows.each { |row| Item.create!(row.attributes.merge(company: @company)) }
      saved = true
    end
    saved ? Result.new(imported_count: rows.size, errors: []) : failure(messages)
  rescue ActiveRecord::RecordNotUnique => error
    failure([Item.unique_error_message(error)])
  end

  def duplicate_messages(rows)
    messages = []
    rows.group_by { |row| row.attributes[:name] }.each_value do |group|
      next if group.size < 2

      group.each { |row| messages << "#{row.number}行目: この品名はすでに使われています" }
    end
    rows.group_by { |row| row.attributes[:barcode].presence }.each do |barcode, group|
      next if barcode.nil? || group.size < 2

      group.each { |row| messages << "#{row.number}行目: このバーコードはすでに使われています" }
    end
    existing_names = @company.items.active.where(name: rows.map { |row| row.attributes[:name] }).pluck(:name)
    existing_barcodes = @company.items.active.where(barcode: rows.filter_map { |row| row.attributes[:barcode].presence }).pluck(:barcode)
    rows.each do |row|
      messages << "#{row.number}行目: この品名はすでに使われています" if existing_names.include?(row.attributes[:name])
      barcode = row.attributes[:barcode].presence
      messages << "#{row.number}行目: このバーコードはすでに使われています" if barcode && existing_barcodes.include?(barcode)
    end
    messages
  end

  def row_messages(rows)
    rows.flat_map do |row|
      item = Item.new(row.attributes.merge(company: @company))
      model_messages = item.valid? ? [] : item.errors.map(&:full_message)
      model_messages.reject! { |message| message.in?(["税区分を選択してください", "この品名はすでに使われています", "このバーコードはすでに使われています"]) }
      (row.errors + model_messages).uniq.map { |message| "#{row.number}行目: #{message}" }
    end
  end

  def failure(errors)
    Result.new(imported_count: 0, errors: errors)
  end
end
