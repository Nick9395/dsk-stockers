class CreateMovementsAndCatalogs < ActiveRecord::Migration[8.1]
  def change
    create_table :departments do |t|
      t.references :company, null: false, foreign_key: true
      t.string :name, null: false
      t.datetime :deleted_at
      t.timestamps
    end
    add_index :departments, [:company_id, :name],
              unique: true, where: "deleted_at IS NULL",
              name: "index_departments_on_active_name"

    create_table :purposes do |t|
      t.references :company, null: false, foreign_key: true
      t.string :name, null: false
      t.datetime :deleted_at
      t.timestamps
    end
    add_index :purposes, [:company_id, :name],
              unique: true, where: "deleted_at IS NULL",
              name: "index_purposes_on_active_name"

    create_table :staff_members do |t|
      t.references :company, null: false, foreign_key: true
      t.string :name, null: false
      t.datetime :deleted_at
      t.timestamps
    end
    add_index :staff_members, [:company_id, :name],
              unique: true, where: "deleted_at IS NULL",
              name: "index_staff_members_on_active_name"

    create_table :staff_member_departments do |t|
      t.references :staff_member, null: false, foreign_key: true
      t.references :department, null: false, foreign_key: true
      t.timestamps
    end
    add_index :staff_member_departments, [:staff_member_id, :department_id],
              unique: true, name: "index_staff_member_departments_on_pair"

    create_table :membership_departments do |t|
      t.references :membership, null: false, foreign_key: true
      t.references :department, null: false, foreign_key: true
      t.timestamps
    end
    add_index :membership_departments, [:membership_id, :department_id],
              unique: true, name: "index_membership_departments_on_pair"

    create_table :tax_rates do |t|
      t.string :category, null: false
      t.integer :rate, null: false
      t.date :effective_on, null: false
      t.timestamps
    end
    add_index :tax_rates, [:category, :effective_on], unique: true

    create_table :movements do |t|
      t.references :company, null: false, foreign_key: true
      t.string :batch_id, null: false
      t.string :kind, null: false
      t.date :occurred_on, null: false
      t.references :item, null: false, foreign_key: true
      t.references :storage_location, null: false, foreign_key: true
      t.references :department, foreign_key: true
      t.references :purpose, foreign_key: true
      t.references :staff_member, foreign_key: true
      t.references :recorded_by, null: false, foreign_key: { to_table: :users }
      t.references :reverses_movement, foreign_key: { to_table: :movements }, index: false
      t.decimal :quantity, precision: 12, scale: 3, null: false
      t.integer :unit_price, null: false
      t.string :tax_category, null: false
      t.integer :tax_rate, null: false
      t.integer :tax_excluded_amount, null: false
      t.integer :tax_amount, null: false
      t.integer :tax_included_amount, null: false
      t.string :supplier_name
      t.string :trouble_reason
      t.timestamps
    end
    add_index :movements, :reverses_movement_id, unique: true, where: "reverses_movement_id IS NOT NULL"
    add_index :movements, [:company_id, :kind, :occurred_on]
    add_index :movements, [:item_id, :storage_location_id]

    reversible do |direction|
      direction.up do
        execute <<~SQL.squish
          INSERT INTO tax_rates (category, rate, effective_on, created_at, updated_at)
          VALUES
            ('standard', 10, '2019-10-01', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
            ('reduced', 8, '2019-10-01', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        SQL
      end
    end
  end
end
