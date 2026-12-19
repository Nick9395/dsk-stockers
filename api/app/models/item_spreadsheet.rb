require "csv"
require "roo"
require "zip"

# 物品の様式と、.xlsx / .csv の読み取り。1行目を項目名、Excelは先頭のシートだけを使う。
module ItemSpreadsheet
  HEADERS = %w[品名 管理種別 単位 税区分 税抜単価 発注点 カテゴリー 管理番号 バーコード 備考].freeze
  MAX_BYTES = 5 * 1024 * 1024
  Result = Struct.new(:rows, :error, keyword_init: true)

  def self.csv
    "\uFEFF#{CSV.generate { |csv| csv << HEADERS }}"
  end

  def self.xlsx
    xlsx_from([HEADERS])
  end

  def self.xlsx_from(rows)
    buffer = Zip::OutputStream.write_buffer do |zip|
      files(rows).each do |name, xml|
        zip.put_next_entry(name)
        zip.write(xml)
      end
    end
    buffer.rewind
    buffer.read
  end

  def self.read(file)
    if file.size.to_i > MAX_BYTES
      return Result.new(rows: [], error: "ファイルが大きすぎます")
    end

    case File.extname(file.original_filename.to_s).downcase
    when ".xlsx"
      rows = read_xlsx(file.path)
      return Result.new(rows: [], error: "このExcelは読み込めませんでした") unless rows

      Result.new(rows: rows, error: nil)
    when ".csv"
      rows = read_csv(file.read)
      return Result.new(rows: [], error: "このCSVは読み込めませんでした") unless rows

      Result.new(rows: rows, error: nil)
    else
      Result.new(rows: [], error: ".xlsx または .csv を選んでください")
    end
  end

  def self.read_xlsx(path)
    workbook = Roo::Excelx.new(path)
    sheet = workbook.sheet(0)
    last_row = sheet.last_row
    last_column = sheet.last_column.to_i
    return [] if last_row.nil? || last_column.zero?

    (1..last_row).map do |row|
      (1..last_column).map { |column| cell_text(sheet, row, column) }
    end
  rescue Roo::Error, Zip::Error
    nil
  end

  def self.cell_text(sheet, row, column)
    value = sheet.formatted_value(row, column)
    value.nil? ? "" : value.to_s
  end

  def self.read_csv(raw)
    text = decode(raw.to_s.b)
    return nil unless text

    CSV.parse(text.sub(/\A\uFEFF/, "")).map { |row| Array(row).map { |cell| cell.to_s } }
  rescue CSV::MalformedCSVError
    nil
  end

  def self.decode(binary)
    if binary.start_with?("\xEF\xBB\xBF".b)
      utf8 = binary.byteslice(3..).to_s.force_encoding(Encoding::UTF_8)
      return utf8 if utf8.valid_encoding?
    end

    utf8 = binary.dup.force_encoding(Encoding::UTF_8)
    return utf8 if utf8.valid_encoding?

    binary.dup.force_encoding(Encoding::Windows_31J).encode(Encoding::UTF_8)
  rescue Encoding::InvalidByteSequenceError, Encoding::UndefinedConversionError
    nil
  end

  def self.files(rows)
    {
      "[Content_Types].xml" => content_types,
      "_rels/.rels" => root_rels,
      "xl/workbook.xml" => workbook,
      "xl/_rels/workbook.xml.rels" => workbook_rels,
      "xl/styles.xml" => styles,
      "xl/worksheets/sheet1.xml" => sheet(rows)
    }
  end

  def self.content_types
    <<~XML
      <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
        <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
        <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
      </Types>
    XML
  end

  def self.root_rels
    <<~XML
      <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
      </Relationships>
    XML
  end

  def self.workbook
    <<~XML
      <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets>
          <sheet name="物品" sheetId="1" r:id="rId1"/>
        </sheets>
      </workbook>
    XML
  end

  def self.workbook_rels
    <<~XML
      <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
      </Relationships>
    XML
  end

  def self.styles
    <<~XML
      <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <numFmts count="1">
          <numFmt numFmtId="164" formatCode="@"/>
        </numFmts>
        <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
        <fills count="2">
          <fill><patternFill patternType="none"/></fill>
          <fill><patternFill patternType="gray125"/></fill>
        </fills>
        <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
        <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
        <cellXfs count="2">
          <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
          <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
        </cellXfs>
      </styleSheet>
    XML
  end

  def self.sheet(rows)
    body = rows.each_with_index.map { |row, index| sheet_row(row, index + 1) }.join
    <<~XML
      <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <cols>
          <col min="8" max="9" width="22" style="1" customWidth="1"/>
        </cols>
        <sheetData>#{body}</sheetData>
      </worksheet>
    XML
  end

  def self.sheet_row(values, row_number)
    cells = values.each_with_index.map { |value, index| sheet_cell(value, index, row_number) }.join
    %(<row r="#{row_number}">#{cells}</row>)
  end

  def self.sheet_cell(value, index, row_number)
    ref = "#{column_name(index)}#{row_number}"
    text_style = [7, 8].include?(index) ? ' s="1"' : ""
    if value.is_a?(Numeric)
      %(<c r="#{ref}"#{text_style}><v>#{value}</v></c>)
    else
      %(<c r="#{ref}" t="inlineStr"#{text_style}><is><t>#{escape(value)}</t></is></c>)
    end
  end

  def self.column_name(index)
    letters = []
    number = index + 1
    while number.positive?
      number, remainder = (number - 1).divmod(26)
      letters.unshift(("A".ord + remainder).chr)
    end
    letters.join
  end

  def self.escape(text)
    text.to_s.gsub("&", "&amp;").gsub("<", "&lt;").gsub(">", "&gt;")
  end

  private_class_method :files, :content_types, :root_rels, :workbook, :workbook_rels, :styles, :sheet, :sheet_row, :sheet_cell, :column_name, :escape, :read_xlsx, :cell_text, :read_csv, :decode
end
