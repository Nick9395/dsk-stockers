require "test_helper"

class ItemImportsTest < ActionDispatch::IntegrationTest
  test "CSVとExcelの物品をまとめて登録し、空欄は消耗品と標準にする" do
    accept_owner("import-owner@example.com", "import0001")
    calls = []
    with_deliver_spy(calls) do
      post "/api/item_imports", params: { file: upload("items.csv", <<~CSV) }
        商品名,単位,税抜単価,在庫数,発注点
        手袋,箱,"1,200円",30,1.5
        ,箱,100,1,
        マスク,枚,,,
      CSV
      assert_response :success
      assert_equal 2, response.parsed_body["imported_count"]
      company = Company.find_by!(code: "import0001")
      gloves = company.items.find_by!(name: "手袋")
      assert_equal "consumable", gloves.kind
      assert_equal "標準", gloves.tax_rate_name.name
      assert_equal 1200, gloves.unit_price
      assert_equal BigDecimal("1.5"), gloves.reorder_point
      assert_equal "枚", company.items.find_by!(name: "マスク").unit
      assert_equal 0, company.movements.count
    end
    assert_empty calls

    bytes = ItemSpreadsheet.xlsx_from([
      ItemSpreadsheet::HEADERS,
      ["ゴーグル", "貸出品", "個", "軽減", 60, 2, "保護", "A-1", "4901234567890", "予備"]
    ])
    post "/api/item_imports", params: { file: upload("items.xlsx", bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") }
    assert_response :success
    goggles = Company.find_by!(code: "import0001").items.find_by!(name: "ゴーグル")
    assert_equal "loan", goggles.kind
    assert_equal "軽減", goggles.tax_rate_name.name
    assert_equal 60, goggles.unit_price
    assert_equal "保護", goggles.category
    assert_equal "A-1", goggles.management_number
    assert_equal "4901234567890", goggles.barcode
    assert_equal "予備", goggles.note
  end

  test "1行でも問題があれば1件も保存しない" do
    accept_owner("import-fail@example.com", "import0002")
    post "/api/items", params: item_params("既存"), as: :json
    assert_response :created

    post "/api/item_imports", params: { file: upload("items.csv", <<~CSV) }
      品名,単位,バーコード
      手袋,箱,1.23E+12
      手袋,個,4901
      既存,箱,4901
      タオル,,4902
    CSV
    assert_response :unprocessable_entity
    errors = response.parsed_body["errors"]
    assert_includes errors, "2行目: バーコードが数値に変換されています"
    assert_includes errors, "2行目: この品名はすでに使われています"
    assert_includes errors, "3行目: この品名はすでに使われています"
    assert_includes errors, "3行目: このバーコードはすでに使われています"
    assert_includes errors, "4行目: この品名はすでに使われています"
    assert_includes errors, "4行目: このバーコードはすでに使われています"
    assert_includes errors, "5行目: 単位を入力してください"
    assert_equal ["既存"], Company.find_by!(code: "import0002").items.pluck(:name)

    post "/api/item_imports", params: { file: upload("items.csv", "単位,備考\n箱,メモ\n") }
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "品名の列がありません"

    post "/api/item_imports", params: { file: upload("items.csv", "品名,単位\n,\n") }
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], "取り込む物品がありません"

    post "/api/item_imports", params: { file: upload("items.xls", "品名,単位\n手袋,箱\n") }
    assert_response :unprocessable_entity
    assert_includes response.parsed_body["errors"], ".xlsx または .csv を選んでください"
    assert_equal 1, Company.find_by!(code: "import0002").items.count
  end

  test "Shift_JISのCSVも登録できる" do
    accept_owner("import-sjis@example.com", "import0003")
    csv = "品名,単位\n手袋,箱\n".encode(Encoding::Windows_31J)
    post "/api/item_imports", params: { file: upload("items.csv", csv) }
    assert_response :success
    assert_equal "箱", Company.find_by!(code: "import0003").items.find_by!(name: "手袋").unit
  end

  test "上限を超えるファイルは保存しない" do
    accept_owner("import-limit@example.com", "import0004")
    stub_const(Item, :LIMIT, 1) do
      post "/api/item_imports", params: { file: upload("items.csv", "品名,単位\n手袋,箱\nマスク,枚\n") }
      assert_response :unprocessable_entity
      assert_includes response.parsed_body["errors"], "物品は1件までです"
      assert_equal 0, Company.find_by!(code: "import0004").items.count
    end
  end

  test "記録者は取り込みも様式も使えない" do
    accept_owner("import-role@example.com", "import0005")
    issue("recorder", "importrec1")
    delete "/api/session"
    post "/api/session", params: { company_code: "import0005", login_id: "importrec1", password: "password12" }, as: :json
    assert_response :success
    post "/api/item_imports", params: { file: upload("items.csv", "品名,単位\n手袋,箱\n") }
    assert_response :forbidden
    get "/api/item_import_template", params: { kind: "csv" }
    assert_response :forbidden
  end

  test "様式はExcelとCSVの両方で項目名を返す" do
    accept_owner("import-template@example.com", "import0006")
    get "/api/item_import_template", params: { kind: "csv" }
    assert_response :success
    assert_includes response.body.delete_prefix("\uFEFF"), "品名,管理種別,単位,税区分,税抜単価,発注点,カテゴリー,管理番号,バーコード,備考"

    get "/api/item_import_template", params: { kind: "xlsx" }
    assert_response :success
    Zip::File.open_buffer(response.body) do |zip|
      assert_includes zip.read("xl/styles.xml").force_encoding(Encoding::UTF_8), 'formatCode="@'
      assert_includes zip.read("xl/worksheets/sheet1.xml").force_encoding(Encoding::UTF_8), "バーコード"
    end
  end

  private

  def accept_owner(email, company_code)
    ActionMailer::Base.deliveries.clear
    User.invite!(email: email)
    token = token_from_last_mail
    put "/api/invitation", params: {
      invitation_token: token,
      company_code: company_code,
      password: "password12",
      password_confirmation: "password12"
    }, as: :json
    assert_response :success
  end

  def issue(role, login_id)
    post "/api/accounts", params: {
      role: role,
      login_id: login_id,
      password: "password12",
      password_confirmation: "password12"
    }, as: :json
    assert_response :created
  end

  def item_params(name)
    {
      name: name,
      kind: "consumable",
      unit: "個",
      tax_rate_name_id: Company.find_by!(code: "import0002").tax_rate_names.find_by!(name: "標準").id,
      unit_price: "",
      reorder_point: "",
      category: "",
      management_number: "",
      barcode: "",
      note: ""
    }
  end

  def upload(name, contents, type = "text/csv")
    file = Tempfile.new(["item-import", File.extname(name)])
    file.binmode
    file.write(contents)
    file.rewind
    @uploads ||= []
    @uploads << file
    Rack::Test::UploadedFile.new(file.path, type, true, original_filename: name)
  end

  def token_from_last_mail
    mail = ActionMailer::Base.deliveries.last
    body = mail.text_part ? mail.text_part.decoded : mail.body.decoded
    escaped = body[/invitation_token=([^&\s]+)/, 1]
    assert escaped, body
    CGI.unescape(escaped)
  end

  def with_deliver_spy(calls)
    original = ReorderAlert.method(:deliver)
    ReorderAlert.define_singleton_method(:deliver) { |*args| calls << args }
    yield
  ensure
    ReorderAlert.define_singleton_method(:deliver) { |*args| original.call(*args) }
  end
end
