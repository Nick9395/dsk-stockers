class AddCompanyTaxRateNames < ActiveRecord::Migration[8.1]
  def up
    create_table :tax_rate_names do |t|
      t.references :company, null: false, foreign_key: true
      t.string :name, null: false
      t.timestamps
    end
    add_index :tax_rate_names, [:company_id, :name], unique: true

    add_reference :tax_rates, :tax_rate_name, foreign_key: true
    add_reference :items, :tax_rate_name, foreign_key: true
    remove_index :tax_rates, name: "index_tax_rates_on_category_and_effective_on"

    copy_rates_to_companies
    relink_items
    missing = connection.select_value("SELECT COUNT(*) FROM items WHERE tax_rate_name_id IS NULL")
    raise "物品の税区分を税率名に移せませんでした" if missing.to_i.positive?

    rewrite_movement_tax_names

    change_column_null :tax_rates, :tax_rate_name_id, false
    remove_column :tax_rates, :category, :string
    add_index :tax_rates, [:tax_rate_name_id, :effective_on], unique: true

    change_column_null :items, :tax_rate_name_id, false
    remove_column :items, :tax_category, :string
  end

  def down
    raise ActiveRecord::IrreversibleMigration
  end

  private

  # これまでの全体税率を、会社ごとの名前にコピーする。金額の列は変えない。
  def copy_rates_to_companies
    now = Time.current
    defaults = { "標準" => "standard", "軽減" => "reduced", "税なし" => "exempt" }
    Company.find_each do |company|
      defaults.each do |label, category|
        name_id = insert_name(company.id, label, now)
        rows = category == "exempt" ? [] : legacy_rows(category)
        rows = [{ "rate" => default_rate(category), "effective_on" => Date.new(2019, 10, 1) }] if rows.empty?
        rows.each do |row|
          insert_rate(name_id, category, row["rate"], row["effective_on"], now)
        end
      end
    end
    execute "DELETE FROM tax_rates WHERE tax_rate_name_id IS NULL"
  end

  def default_rate(category)
    return 8 if category == "reduced"
    return 0 if category == "exempt"

    10
  end

  def legacy_rows(category)
    connection.select_all("SELECT rate, effective_on FROM tax_rates WHERE category = #{connection.quote(category)} AND tax_rate_name_id IS NULL").to_a
  end

  def relink_items
    { "standard" => "標準", "reduced" => "軽減", "exempt" => "税なし" }.each do |category, label|
      execute <<~SQL.squish
        UPDATE items
        SET tax_rate_name_id = tax_rate_names.id
        FROM tax_rate_names
        WHERE tax_rate_names.company_id = items.company_id
          AND tax_rate_names.name = #{connection.quote(label)}
          AND items.tax_category = #{connection.quote(category)}
      SQL
    end
  end

  def rewrite_movement_tax_names
    execute <<~SQL.squish
      UPDATE movements
      SET tax_category = CASE tax_category
        WHEN 'standard' THEN '標準'
        WHEN 'reduced' THEN '軽減'
        WHEN 'exempt' THEN '税なし'
        ELSE tax_category
      END
    SQL
  end

  def insert_name(company_id, label, now)
    execute <<~SQL.squish
      INSERT INTO tax_rate_names (company_id, name, created_at, updated_at)
      VALUES (#{company_id.to_i}, #{connection.quote(label)}, #{connection.quote(now)}, #{connection.quote(now)})
    SQL
    connection.select_value(
      "SELECT id FROM tax_rate_names WHERE company_id = #{company_id.to_i} AND name = #{connection.quote(label)}"
    )
  end

  def insert_rate(name_id, category, rate, effective_on, now)
    execute <<~SQL.squish
      INSERT INTO tax_rates (tax_rate_name_id, category, rate, effective_on, created_at, updated_at)
      VALUES (#{name_id.to_i}, #{connection.quote(category)}, #{rate.to_i}, #{connection.quote(effective_on)}, #{connection.quote(now)}, #{connection.quote(now)})
    SQL
  end
end
