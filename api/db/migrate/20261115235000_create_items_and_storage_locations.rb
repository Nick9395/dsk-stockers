class CreateItemsAndStorageLocations < ActiveRecord::Migration[8.1]
  def change
    create_table :storage_locations do |t|
      t.references :company, null: false, foreign_key: true
      t.string :name, null: false
      t.datetime :deleted_at
      t.timestamps
    end
    add_index :storage_locations, [:company_id, :name],
              unique: true,
              where: "deleted_at IS NULL",
              name: "index_storage_locations_on_active_name"

    create_table :items do |t|
      t.references :company, null: false, foreign_key: true
      t.string :name, null: false
      t.string :kind, null: false
      t.string :unit, null: false
      t.string :tax_category, null: false
      t.integer :unit_price
      t.decimal :reorder_point, precision: 12, scale: 3
      t.string :category
      t.string :management_number
      t.string :barcode
      t.text :note
      t.string :photo_url
      t.datetime :deleted_at
      t.timestamps
    end
    add_index :items, [:company_id, :name],
              unique: true,
              where: "deleted_at IS NULL",
              name: "index_items_on_active_name"
    add_index :items, [:company_id, :barcode],
              unique: true,
              where: "deleted_at IS NULL AND barcode IS NOT NULL",
              name: "index_items_on_active_barcode"
  end
end
