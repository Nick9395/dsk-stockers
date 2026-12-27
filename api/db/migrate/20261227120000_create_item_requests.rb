class CreateItemRequests < ActiveRecord::Migration[8.1]
  def change
    create_table :item_requests do |t|
      t.references :company, null: false, foreign_key: true
      t.references :user, null: false, foreign_key: true
      t.references :staff_member, foreign_key: true
      t.references :item, foreign_key: true
      t.string :kind, null: false
      t.date :requested_on, null: false
      t.string :body, null: false, default: ""
      t.string :barcode
      t.string :status, null: false, default: "open"
      t.date :withdrawal_on
      t.string :withdrawal_reason, null: false, default: ""
      t.timestamps
    end

    add_index :item_requests, [:company_id, :status]
  end
end
